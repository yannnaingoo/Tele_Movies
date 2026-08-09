import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { writeAdminLog } from "@/lib/auth/admin-log";
import { createAdminDataClient } from "@/lib/supabase/server";
import { categoryDeleteSchema, categorySchema, slugifyLabel } from "@/lib/validation/catalog";

export async function GET() {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const db = await createAdminDataClient();
    const { data: categories, error } = await db
      .from("categories")
      .select("id,slug,name,sort_order,created_at")
      .order("sort_order")
      .order("name");
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    const { data: links } = await db.from("video_categories").select("category_id");
    const counts = new Map<string, number>();
    for (const row of links ?? []) {
      counts.set(row.category_id, (counts.get(row.category_id) ?? 0) + 1);
    }

    return NextResponse.json({
      data: (categories ?? []).map((cat) => ({
        ...cat,
        video_count: counts.get(cat.id) ?? 0,
      })),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Admin database client unavailable." },
      { status: 503 },
    );
  }
}

export async function POST(request: NextRequest) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const deleteParsed = categoryDeleteSchema.safeParse(body);
  if (deleteParsed.success) {
    let db;
    try {
      db = await createAdminDataClient();
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Admin database client unavailable." },
        { status: 503 },
      );
    }

    const { count, error: countError } = await db
      .from("video_categories")
      .select("video_id", { count: "exact", head: true })
      .eq("category_id", deleteParsed.data.id);

    if (countError) {
      return NextResponse.json({ error: countError.message }, { status: 400 });
    }
    if ((count ?? 0) > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete: ${count} video(s) are still assigned to this category. Reassign or remove those videos first.`,
          video_count: count,
        },
        { status: 409 },
      );
    }

    const { data: removed } = await db
      .from("categories")
      .select("id,name,slug")
      .eq("id", deleteParsed.data.id)
      .maybeSingle();
    const { error } = await db.from("categories").delete().eq("id", deleteParsed.data.id);
    if (!error) {
      await writeAdminLog({
        action: "category.delete",
        details: { id: deleteParsed.data.id, name: removed?.name, slug: removed?.slug },
      });
    }
    return NextResponse.json({ deleted: !error, error: error?.message }, { status: error ? 400 : 200 });
  }

  const raw = body as { slug?: string; name?: string };
  if (raw && typeof raw === "object" && (!raw.slug || !String(raw.slug).trim()) && raw.name) {
    (body as { slug: string }).slug = slugifyLabel(String(raw.name));
  }

  const parsed = categorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  let db;
  try {
    db = await createAdminDataClient();
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Admin database client unavailable." },
      { status: 503 },
    );
  }

  const { id, delete: _ignored, ...payload } = parsed.data;
  const query = id
    ? db.from("categories").update(payload).eq("id", id)
    : db.from("categories").insert(payload);
  const { data, error } = await query.select().single();
  if (!error && data) {
    await writeAdminLog({
      action: id ? "category.update" : "category.create",
      details: { id: data.id, name: data.name, slug: data.slug },
    });
  }
  return NextResponse.json({ data, error: error?.message }, { status: error ? 400 : 200 });
}
