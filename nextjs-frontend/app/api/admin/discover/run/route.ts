import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { writeAdminLog } from "@/lib/auth/admin-log";
import { normalizeScrapeOptions } from "@/lib/scraper/categoryMap";
import { runServerlessIngest } from "@/lib/scraper/runIngest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Admin Discover → Run scraper now.
 * Runs fully in-process (serverless) — no Python VPS required.
 */
export async function POST(request: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let raw: Record<string, unknown> = {};
  try {
    raw = (await request.json()) as Record<string, unknown>;
  } catch {
    raw = {};
  }

  const options = normalizeScrapeOptions({
    category: typeof raw.category === "string" ? raw.category : undefined,
    keyword: typeof raw.keyword === "string" ? raw.keyword : undefined,
    page: typeof raw.page === "number" ? raw.page : Number(raw.page),
    limit: typeof raw.limit === "number" ? raw.limit : Number(raw.limit),
    api_only: typeof raw.api_only === "boolean" ? raw.api_only : undefined,
    active_providers: Array.isArray(raw.active_providers)
      ? (raw.active_providers as string[])
      : undefined,
  });

  try {
    const result = await runServerlessIngest(options);
    await writeAdminLog({
      action: "discover.scrape_run",
      details: {
        mode: "serverless",
        inserted: result.api.inserted + result.html.reduce((s, r) => s + r.inserted_count, 0),
        api: result.api,
        htmlSources: result.html.map((r) => r.source),
        options: result.options,
      },
    }).catch(() => undefined);

    if (!result.ok) {
      return NextResponse.json(
        { accepted: false, error: result.message, ...result },
        { status: 409 },
      );
    }

    return NextResponse.json({
      accepted: true,
      mode: "serverless",
      options: result.options,
      api: result.api,
      html: result.html,
      message: result.message,
    });
  } catch (error) {
    console.error("[discover/run] serverless ingest failed", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Serverless scrape failed. Check Supabase credentials and provider toggles.",
        code: "SERVERLESS_SCRAPE_FAILED",
      },
      { status: 500 },
    );
  }
}
