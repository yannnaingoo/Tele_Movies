import { NextRequest, NextResponse } from "next/server";
import { listPublicVideos } from "@/lib/videos/queries";
import { formatDataStoreError, logDataStoreError } from "@/lib/supabase/errors";
import { hasSupabaseConfig } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!hasSupabaseConfig()) {
    return NextResponse.json(
      {
        error:
          "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local.",
      },
      { status: 503 },
    );
  }

  const { searchParams } = request.nextUrl;
  try {
    const limitRaw = searchParams.get("limit") ?? searchParams.get("pageSize");
    const limit = limitRaw ? Number.parseInt(limitRaw, 10) : undefined;
    const result = await listPublicVideos({
      category: searchParams.get("category"),
      page: searchParams.get("page"),
      q: searchParams.get("q"),
      sort: searchParams.get("sort"),
      pageSize: Number.isFinite(limit) ? limit : undefined,
    });
    return NextResponse.json({
      ...result,
      hasMore: result.page < result.totalPages,
    });
  } catch (error) {
    logDataStoreError("api/videos", error);
    const message = formatDataStoreError(error);
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
