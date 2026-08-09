import { NextResponse } from "next/server";
import {
  createClient,
  createAdminDataClient,
  hasSupabaseConfigAsync,
} from "@/lib/supabase/server";
import { formatDataStoreError, logDataStoreError } from "@/lib/supabase/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Lightweight DB connectivity probe for debugging. */
export async function GET() {
  if (!(await hasSupabaseConfigAsync())) {
    return NextResponse.json(
      {
        ok: false,
        configured: false,
        error:
          "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY. On Cloudflare set them under Worker Settings → Variables and Secrets (Runtime) and as Build variables.",
      },
      { status: 503 },
    );
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const hasService = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());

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
          url,
          hasServiceRole: hasService,
          latencyMs: ms,
          error: formatDataStoreError(error),
        },
        { status: 503 },
      );
    }

    return NextResponse.json({
      ok: true,
      configured: true,
      url,
      hasServiceRole: hasService,
      latencyMs: ms,
      videosVisible: count ?? null,
      sample: data ?? null,
    });
  } catch (error) {
    logDataStoreError("api/health/db", error);
    return NextResponse.json(
      {
        ok: false,
        configured: true,
        url,
        hasServiceRole: hasService,
        error: formatDataStoreError(error),
      },
      { status: 503 },
    );
  }
}
