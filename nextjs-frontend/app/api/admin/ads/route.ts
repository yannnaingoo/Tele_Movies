import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { writeAdminLog } from "@/lib/auth/admin-log";
import { createAdminDataClient } from "@/lib/supabase/server";
import { adSlotSchema } from "@/lib/validation/ads";
import { z } from "zod";

const adDeleteSchema = z.object({
  id: z.string().uuid(),
  delete: z.literal(true),
});

export async function GET() {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const db = await createAdminDataClient();
    const { data, error } = await db.from("ad_slots").select("*").order("placement").order("display_order");
    return NextResponse.json({ data, error: error?.message }, { status: error ? 400 : 200 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Admin database client unavailable." },
      { status: 503 },
    );
  }
}

export async function POST(req: NextRequest) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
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

  const deleteParsed = adDeleteSchema.safeParse(body);
  if (deleteParsed.success) {
    const { data: existing } = await db
      .from("ad_slots")
      .select("id,placement")
      .eq("id", deleteParsed.data.id)
      .maybeSingle();
    const { error } = await db.from("ad_slots").delete().eq("id", deleteParsed.data.id);
    if (!error) {
      await writeAdminLog({
        action: "ad.delete",
        details: { id: deleteParsed.data.id, placement: existing?.placement },
      });
    }
    return NextResponse.json({ deleted: !error, error: error?.message }, { status: error ? 400 : 200 });
  }

  const parsed = adSlotSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const { id, ...payload } = parsed.data;
  // Older DBs without migration 022 may reject click_threshold — retry without it.
  let query = id ? db.from("ad_slots").update(payload).eq("id", id) : db.from("ad_slots").insert(payload);
  let { data, error } = await query.select().single();
  if (error && /click_threshold/i.test(error.message)) {
    const { click_threshold: _ignored, ...legacy } = payload;
    query = id
      ? db.from("ad_slots").update(legacy).eq("id", id)
      : db.from("ad_slots").insert(legacy);
    ({ data, error } = await query.select().single());
  }
  if (!error && data) {
    await writeAdminLog({
      action: id ? "ad.update" : "ad.create",
      details: {
        id: data.id,
        placement: data.placement,
        enabled: data.enabled,
        click_threshold: payload.click_threshold,
      },
    });
  }
  return NextResponse.json({ data, error: error?.message }, { status: error ? 400 : 200 });
}
