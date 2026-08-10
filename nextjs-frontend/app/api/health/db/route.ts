import { NextResponse } from "next/server";
import {
  createClient,
  createAdminDataClient,
  hasSupabaseConfigAsync,
} from "@/lib/supabase/server";
import { formatDataStoreError, logDataStoreError } from "@/lib/supabase/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const WATCH_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "ADMIN_SESSION_SECRET",
  "CRON_SECRET",
] as const;

function present(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

async function envDiagnostics() {
  const processEnv: Record<string, boolean> = {};
  const cloudflareEnv: Record<string, boolean> = {};
  let cloudflareContextOk = false;

  for (const key of WATCH_KEYS) {
    processEnv[key] = present(process.env[key]);
  }

  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const ctx = await getCloudflareContext({ async: true });
    cloudflareContextOk = Boolean(ctx?.env);
    const env = (ctx?.env ?? {}) as Record<string, unknown>;
    for (const key of WATCH_KEYS) {
      cloudflareEnv[key] = present(env[key]);
    }
  } catch {
    for (const key of WATCH_KEYS) cloudflareEnv[key] = false;
  }

  return { processEnv, cloudflareEnv, cloudflareContextOk };
}

/** Lightweight DB connectivity probe for debugging. */
export async function GET() {
  const diagnostics = await envDiagnostics();
  const configured = await hasSupabaseConfigAsync();

  if (!configured) {
    return NextResponse.json(
      {
        ok: false,
        configured: false,
        diagnostics,
        error:
          "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY at Worker runtime. Add them under Workers → tele-movies → Settings → Variables and Secrets (Production Runtime), not only Build variables, then redeploy with --keep-vars.",
      },
      { status: 503 },
    );
  }

  const hasService = diagnostics.processEnv.SUPABASE_SERVICE_ROLE_KEY ||
    diagnostics.cloudflareEnv.SUPABASE_SERVICE_ROLE_KEY;

  try {
    const supabase = hasService ? await createAdminDataClient() : await createClient();
    const started = Date.now();
    const { data, error, count } = await supabase
      .from("videos")
      .select("id", { count: "exact", head: true })
      .limit(1);
    const ms = Date.now() - started;

    if (error) {
      logDataStoreError("api/health/db", error);
      return NextResponse.json(
        {
          ok: false,
          configured: true,
          hasServiceRole: hasService,
          latencyMs: ms,
          diagnostics,
          error: formatDataStoreError(error),
        },
        { status: 503 },
      );
    }

    return NextResponse.json({
      ok: true,
      configured: true,
      hasServiceRole: hasService,
      latencyMs: ms,
      videosVisible: count ?? null,
      sample: data ?? null,
      diagnostics,
    });
  } catch (error) {
    logDataStoreError("api/health/db", error);
    return NextResponse.json(
      {
        ok: false,
        configured: true,
        hasServiceRole: hasService,
        diagnostics,
        error: formatDataStoreError(error),
      },
      { status: 503 },
    );
  }
}
