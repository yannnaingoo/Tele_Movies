import { NextRequest, NextResponse } from "next/server";
import { writeAdminLog } from "@/lib/auth/admin-log";
import { normalizeScrapeOptions } from "@/lib/scraper/categoryMap";
import { runServerlessIngest } from "@/lib/scraper/runIngest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

function authorizeCron(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const auth = request.headers.get("authorization") || "";
  if (auth === `Bearer ${secret}`) return true;
  const headerSecret = request.headers.get("x-cron-secret") || "";
  return headerSecret === secret;
}

/**
 * Unattended serverless scrape (Cloudflare Cron / HTTP cron).
 * Default: API providers only for short Worker runs; pass ?html=1 to include HTML sources.
 */
export async function GET(request: NextRequest) {
  return handle(request);
}

export async function POST(request: NextRequest) {
  return handle(request);
}

async function handle(request: NextRequest) {
  if (!authorizeCron(request)) {
    return NextResponse.json({ error: "Unauthorized cron request." }, { status: 401 });
  }

  const includeHtml = request.nextUrl.searchParams.get("html") === "1";
  const page = Number(request.nextUrl.searchParams.get("page") || "1");
  const limit = Number(request.nextUrl.searchParams.get("limit") || "20");
  const category = request.nextUrl.searchParams.get("category") || "asian";

  const options = normalizeScrapeOptions({
    category,
    page,
    limit,
    api_only: !includeHtml,
  });

  try {
    const result = await runServerlessIngest(options);
    await writeAdminLog({
      action: "cron.scrape",
      details: {
        mode: "serverless",
        api: result.api,
        html: result.html,
        options: result.options,
      },
    }).catch(() => undefined);

    return NextResponse.json(result, { status: result.ok ? 200 : 409 });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Cron scrape failed",
      },
      { status: 500 },
    );
  }
}
