import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { createAdminDataClient } from "@/lib/supabase/server";
import { navLinkDeleteSchema, navLinkSchema } from "@/lib/validation/catalog";

export async function GET() {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const db = await createAdminDataClient();
    const { data, error } = await db
      .from("nav_links")
      .select("*")
      .order("sort_order")
      .order("label");
    return NextResponse.json({ data, error: error?.message }, { status: error ? 400 : 200 });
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

  const deleteParsed = navLinkDeleteSchema.safeParse(body);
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
    const { error } = await db.from("nav_links").delete().eq("id", deleteParsed.data.id);
    return NextResponse.json({ deleted: !error, error: error?.message }, { status: error ? 400 : 200 });
  }

  // Bulk reorder: { reorder: [{ id, sort_order }] }
  if (body && typeof body === "object" && Array.isArray((body as { reorder?: unknown }).reorder)) {
    const items = (body as { reorder: { id: string; sort_order: number }[] }).reorder;
    let db;
    try {
      db = await createAdminDataClient();
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Admin database client unavailable." },
        { status: 503 },
      );
    }
    for (const item of items) {
      if (!item?.id || typeof item.sort_order !== "number") continue;
      const { error } = await db
        .from("nav_links")
        .update({ sort_order: item.sort_order, updated_at: new Date().toISOString() })
        .eq("id", item.id);
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    }
    const { data } = await db.from("nav_links").select("*").order("sort_order").order("label");
    return NextResponse.json({ data });
  }

  const parsed = navLinkSchema.safeParse(body);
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
  const row = { ...payload, updated_at: new Date().toISOString() };
  const query = id ? db.from("nav_links").update(row).eq("id", id) : db.from("nav_links").insert(row);
  const { data, error } = await query.select().single();
  return NextResponse.json({ data, error: error?.message }, { status: error ? 400 : 200 });
}
