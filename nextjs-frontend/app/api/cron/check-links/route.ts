import { NextRequest, NextResponse } from "next/server";
import { writeAdminLog } from "@/lib/auth/admin-log";
import { runBrokenLinkCheck } from "@/lib/videos/linkCheck";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorizeCron(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;

  const auth = request.headers.get("authorization") || "";
  if (auth === `Bearer ${secret}`) return true;

  const headerSecret = request.headers.get("x-cron-secret") || "";
  return headerSecret === secret;
}

/**
 * Daily broken stream / link checker.
 * Secure with CRON_SECRET (Authorization: Bearer <secret>).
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

  let limit: number | undefined;
  try {
    const url = new URL(request.url);
    const raw = url.searchParams.get("limit");
    if (raw) limit = Number.parseInt(raw, 10);
  } catch {
    // ignore
  }

  try {
    const result = await runBrokenLinkCheck({ limit });
    await writeAdminLog({
      action: "cron.check_links",
      details: {
        checked: result.checked,
        healthy: result.healthy,
        failed: result.failed,
        deactivated: result.deactivated,
        unpublished: result.unpublished,
        flagged: result.flagged,
        action: result.action,
        autoActionsEnabled: result.autoActionsEnabled,
        sampleErrors: result.errors.slice(0, 10),
      },
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("[cron/check-links]", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Link check failed." },
      { status: 500 },
    );
  }
}
