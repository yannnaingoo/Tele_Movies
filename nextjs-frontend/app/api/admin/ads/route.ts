import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { writeAdminLog } from "@/lib/auth/admin-log";
import { mergeAdDomainList } from "@/lib/ads/domain";
import { createAdminDataClient } from "@/lib/supabase/server";
import { adSlotSchema } from "@/lib/validation/ads";
import { z } from "zod";

const adDeleteSchema = z.object({
  id: z.string().uuid(),
  delete: z.literal(true),
});

function missingColumn(message: string | undefined, column: string): boolean {
  if (!message) return false;
  return (
    new RegExp(`\\b${column}\\b`, "i").test(message) &&
    /does not exist|schema cache|could not find/i.test(message)
  );
}

export async function GET() {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const db = await createAdminDataClient();
    const { data, error } = await db.from("ad_slots").select("*").order("placement").order("display_order");
    const domains = mergeAdDomainList((data ?? []).map((row) => row.domain as string | null));
    return NextResponse.json({ data, domains, error: error?.message }, { status: error ? 400 : 200 });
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
        details: {
          id: deleteParsed.data.id,
          placement: existing?.placement,
        },
      });
    }
    return NextResponse.json({ deleted: !error, error: error?.message }, { status: error ? 400 : 200 });
  }

  const parsed = adSlotSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const { id, ...payload } = parsed.data;
  let nextPayload: Record<string, unknown> = { ...payload };
  let data = null;
  let error: { message: string } | null = null;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const query = id
      ? db.from("ad_slots").update(nextPayload).eq("id", id)
      : db.from("ad_slots").insert(nextPayload);
    ({ data, error } = await query.select().single());
    if (!error) break;
    const next = { ...nextPayload };
    if (missingColumn(error.message, "click_threshold") || /click_threshold/i.test(error.message)) {
      delete next.click_threshold;
    }
    if (missingColumn(error.message, "domain") || /\bdomain\b/i.test(error.message)) {
      delete next.domain;
    }
    if (JSON.stringify(next) === JSON.stringify(nextPayload)) break;
    nextPayload = next;
  }

  if (!error && data) {
    await writeAdminLog({
      action: id ? "ad.update" : "ad.create",
      details: {
        id: data.id,
        placement: data.placement,
        domain: payload.domain,
        enabled: data.enabled,
        click_threshold: payload.click_threshold,
      },
    });
  }
  return NextResponse.json({ data, error: error?.message }, { status: error ? 400 : 200 });
}
