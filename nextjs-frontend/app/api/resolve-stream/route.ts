import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminDataClient } from "@/lib/supabase/server";
import {
  isLikelyTrailerStream,
  resolvePlaybackFromSource,
} from "@/lib/media/extractPlayback";
import { preferStableTubePlayback } from "@/lib/media/tubePlayback";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function repairPlaybackRow(
  videoId: string | undefined,
  patch: { stream_url: string | null; embed_url: string | null },
  label: string,
) {
  if (!videoId) return;
  try {
    const admin = await createAdminDataClient();
    await admin
      .from("videos")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", videoId);
  } catch (error) {
    console.warn(`[resolve-stream] ${label} row repair skipped`, error);
  }
}

/**
 * Fresh stream/embed extraction for watch playback.
 * Tube providers (RedTube / XVideos / XNXX / EPorner) resolve to official embeds.
 *
 * GET /api/resolve-stream?videoId=...
 * GET /api/resolve-stream?sourceUrl=...
 */
export async function GET(request: NextRequest) {
  const videoId = request.nextUrl.searchParams.get("videoId")?.trim();
  let sourceUrl = request.nextUrl.searchParams.get("sourceUrl")?.trim() || null;
  let storedStream: string | null = null;
  let storedEmbed: string | null = null;

  if (videoId) {
    const supabase = await createClient();
    const { data: video, error } = await supabase
      .from("videos")
      .select("id,source_url,stream_url,embed_url,status,deleted_at,is_active")
      .eq("id", videoId)
      .maybeSingle();

    if (
      error ||
      !video ||
      video.status !== "published" ||
      video.deleted_at ||
      video.is_active === false
    ) {
      return NextResponse.json({ error: "Video not found" }, { status: 404 });
    }

    sourceUrl = video.source_url || null;
    storedStream = video.stream_url || null;
    storedEmbed = video.embed_url || null;
  }

  const stable = preferStableTubePlayback({
    sourceUrl,
    streamUrl: storedStream,
    embedUrl: storedEmbed,
  });

  if (stable.isStable && stable.embedUrl) {
    if (videoId && (storedStream || storedEmbed !== stable.embedUrl)) {
      await repairPlaybackRow(
        videoId,
        { stream_url: null, embed_url: stable.embedUrl },
        stable.provider || "tube",
      );
    }

    return NextResponse.json(
      {
        streamUrl: null,
        embedUrl: stable.embedUrl,
        fresh: true,
        provider: stable.provider,
        sourceUrl,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!sourceUrl) {
    return NextResponse.json(
      {
        streamUrl: storedStream,
        embedUrl: storedEmbed,
        fresh: false,
        reason: "No source_url to re-fetch",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const resolved = await resolvePlaybackFromSource(sourceUrl);
    let streamUrl = resolved.streamUrl || storedStream;
    let embedUrl = resolved.embedUrl || storedEmbed;

    if (streamUrl && embedUrl && isLikelyTrailerStream(streamUrl, embedUrl)) {
      streamUrl = null;
    }

    const after = preferStableTubePlayback({
      sourceUrl,
      streamUrl,
      embedUrl,
    });
    if (after.isStable) {
      streamUrl = null;
      embedUrl = after.embedUrl;
    }

    return NextResponse.json(
      {
        streamUrl,
        embedUrl,
        fresh: Boolean(resolved.streamUrl || resolved.embedUrl || embedUrl),
        provider: after.provider,
        sourceStatus: resolved.status,
        sourceUrl,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[resolve-stream]", error);
    const fallback = preferStableTubePlayback({
      sourceUrl,
      streamUrl: storedStream,
      embedUrl: storedEmbed,
    });
    return NextResponse.json(
      {
        streamUrl: fallback.isStable ? null : storedStream,
        embedUrl: fallback.embedUrl || storedEmbed,
        fresh: false,
        provider: fallback.provider,
        error: error instanceof Error ? error.message : "resolve failed",
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }
}
