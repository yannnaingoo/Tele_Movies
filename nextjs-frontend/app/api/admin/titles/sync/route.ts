import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { writeAdminLog } from "@/lib/auth/admin-log";
import { createAdminDataClient } from "@/lib/supabase/server";
import { scrapeMmallcarTitles } from "@/lib/scrapers/mmallcar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * POST /api/admin/titles/sync
 * Scrapes mmallcar.com video titles via Playwright and upserts into telegram_titles.
 */
export async function POST() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let scraped;
  try {
    scraped = await scrapeMmallcarTitles({ maxRounds: 35, timeoutMs: 90_000 });
  } catch (error) {
    console.error("[titles/sync] scrape failed", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to scrape mmallcar.com titles (HTTP/cheerio). The site may be blocking requests or layout changed.",
      },
      { status: 502 },
    );
  }

  if (scraped.titles.length === 0) {
    return NextResponse.json(
      {
        error: "No Burmese titles found on mmallcar.com. The site layout may have changed.",
        scraped: 0,
        durationMs: scraped.durationMs,
      },
      { status: 422 },
    );
  }

  let db;
  try {
    db = await createAdminDataClient();
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Admin database unavailable." },
      { status: 503 },
    );
  }

  const unique = [
    ...new Map(scraped.titles.map((title) => [title.toLowerCase(), title])).values(),
  ];

  let inserted = 0;
  let skipped = 0;
  const chunkSize = 40;

  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize).map((title) => ({
      title,
      is_pinned: false,
      used_count: 0,
    }));

    const { data, error } = await db
      .from("telegram_titles")
      .upsert(chunk, { onConflict: "title", ignoreDuplicates: true })
      .select("id");

    if (error) {
      // Missing table or unique constraint — fall back to per-row inserts.
      if (/telegram_titles|schema cache|PGRST/i.test(error.message)) {
        return NextResponse.json(
          {
            error:
              "Apply supabase/migrations/023_telegram_titles.sql in the Supabase SQL editor, then retry.",
            scraped: unique.length,
          },
          { status: 503 },
        );
      }

      for (const row of chunk) {
        const result = await db.from("telegram_titles").insert(row).select("id").maybeSingle();
        if (result.error) skipped += 1;
        else inserted += 1;
      }
    } else {
      const count = data?.length ?? 0;
      inserted += count;
      skipped += chunk.length - count;
    }
  }

  await writeAdminLog({
    action: "telegram_title.sync_mmallcar",
    details: {
      scraped: scraped.titles.length,
      unique: unique.length,
      inserted,
      skipped,
      durationMs: scraped.durationMs,
      sourceUrl: scraped.sourceUrl,
    },
  });

  return NextResponse.json({
    ok: true,
    scraped: scraped.titles.length,
    unique: unique.length,
    inserted,
    skipped,
    durationMs: scraped.durationMs,
    sourceUrl: scraped.sourceUrl,
    sample: unique.slice(0, 8),
  });
}
