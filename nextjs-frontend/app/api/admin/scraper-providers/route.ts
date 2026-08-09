import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { createAdminDataClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const PROVIDER_IDS = ["eporner", "redtube", "xnxx", "xvideos"] as const;

const updateSchema = z.object({
  providers: z
    .array(
      z.object({
        id: z.enum(PROVIDER_IDS),
        is_enabled: z.boolean(),
      }),
    )
    .min(1),
});

const DEFAULTS = [
  { id: "eporner", display_name: "EPorner", kind: "api", is_enabled: true, sort_order: 10 },
  { id: "redtube", display_name: "RedTube", kind: "api", is_enabled: true, sort_order: 20 },
  { id: "xnxx", display_name: "XNXX", kind: "html", is_enabled: true, sort_order: 30 },
  { id: "xvideos", display_name: "XVideos", kind: "html", is_enabled: true, sort_order: 40 },
];

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const db = await createAdminDataClient();
    const { data, error } = await db
      .from("scraper_providers")
      .select("id,display_name,kind,is_enabled,sort_order,updated_at")
      .order("sort_order", { ascending: true });

    if (error) {
      // Table may not be migrated yet — return defaults so UI still works.
      if (/scraper_providers|PGRST205|schema cache/i.test(error.message)) {
        return NextResponse.json({
          data: DEFAULTS,
          warning: "scraper_providers table missing — apply migration 015_scraper_providers.sql",
        });
      }
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ data: data ?? DEFAULTS });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Admin database client unavailable." },
      { status: 503 },
    );
  }
}

export async function POST(request: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const db = await createAdminDataClient();
    const now = new Date().toISOString();
    const rows = parsed.data.providers.map((item) => ({
      id: item.id,
      is_enabled: item.is_enabled,
      updated_at: now,
      // Keep display metadata stable on upsert if row is missing.
      display_name:
        DEFAULTS.find((d) => d.id === item.id)?.display_name ?? item.id,
      kind: DEFAULTS.find((d) => d.id === item.id)?.kind ?? "api",
      sort_order: DEFAULTS.find((d) => d.id === item.id)?.sort_order ?? 100,
    }));

    const { data, error } = await db
      .from("scraper_providers")
      .upsert(rows, { onConflict: "id" })
      .select("id,display_name,kind,is_enabled,sort_order,updated_at")
      .order("sort_order", { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    // Keep HTML scraper_sources.is_enabled in sync for xnxx / xvideos.
    for (const item of parsed.data.providers) {
      if (item.id === "xnxx" || item.id === "xvideos") {
        await db
          .from("scraper_sources")
          .update({ is_enabled: item.is_enabled, updated_at: now })
          .eq("name", item.id);
      }
    }

    return NextResponse.json({ data: data ?? rows, saved: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Admin database client unavailable." },
      { status: 503 },
    );
  }
}
