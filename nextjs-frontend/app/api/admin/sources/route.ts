import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { createAdminDataClient } from "@/lib/supabase/server";
import { scraperSourceDeleteSchema, scraperSourceSchema } from "@/lib/validation/sources";

export async function GET() {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const db = await createAdminDataClient();
    const { data, error } = await db.from("scraper_sources").select("*").order("display_name", { ascending: true });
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

  const deleteParsed = scraperSourceDeleteSchema.safeParse(body);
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
    const { error } = await db.from("scraper_sources").delete().eq("id", deleteParsed.data.id);
    return NextResponse.json({ deleted: !error, error: error?.message }, { status: error ? 400 : 200 });
  }

  const parsed = scraperSourceSchema.safeParse(body);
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

  const row = {
    ...payload,
    notes: payload.notes || null,
    updated_at: new Date().toISOString(),
  };

  const query = id
    ? db.from("scraper_sources").update(row).eq("id", id)
    : db.from("scraper_sources").insert(row);

  const { data, error } = await query.select().single();
  return NextResponse.json({ data, error: error?.message }, { status: error ? 400 : 200 });
}
