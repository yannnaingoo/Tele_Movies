import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminDataClient } from "@/lib/supabase/server";
import {
  isLikelyTrailerStream,
  isNativeMediaUrl,
  resolvePlaybackFromSource,
  tubePageCandidates,
} from "@/lib/media/extractPlayback";
import { isAdInjectingTubeUrl, preferStableTubePlayback } from "@/lib/media/tubePlayback";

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
 * Fresh native stream extraction for watch playback.
 * Tube providers (XVideos / XNXX / EPorner / RedTube) resolve to HLS/MP4 —
 * never to ad-injecting iframes.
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

  const identified = preferStableTubePlayback({
    sourceUrl,
    streamUrl: storedStream,
    embedUrl: storedEmbed,
  });

  const pages = tubePageCandidates({
    sourceUrl,
    streamUrl: storedStream,
    embedUrl: storedEmbed,
  });

  let streamUrl = isNativeMediaUrl(storedStream) ? storedStream : null;
  let embedUrl = storedEmbed;
  let sourceStatus: number | undefined;
  let fresh = false;

  for (const page of pages) {
    try {
      const resolved = await resolvePlaybackFromSource(page);
      sourceStatus = resolved.status;
      if (resolved.embedUrl && !embedUrl) embedUrl = resolved.embedUrl;
      if (resolved.streamUrl && isNativeMediaUrl(resolved.streamUrl)) {
        streamUrl = resolved.streamUrl;
        fresh = true;
        break;
      }
    } catch (error) {
      console.warn("[resolve-stream] page extract failed", page, error);
    }
  }

  if (streamUrl && embedUrl && isLikelyTrailerStream(streamUrl, embedUrl)) {
    streamUrl = null;
    for (const page of pages.filter((p) => isAdInjectingTubeUrl(p))) {
      try {
        const resolved = await resolvePlaybackFromSource(page);
        if (resolved.streamUrl && isNativeMediaUrl(resolved.streamUrl)) {
          streamUrl = resolved.streamUrl;
          fresh = true;
          break;
        }
      } catch {
        /* continue */
      }
    }
  }

  if (!isNativeMediaUrl(streamUrl) && (isAdInjectingTubeUrl(embedUrl) || isAdInjectingTubeUrl(streamUrl))) {
    streamUrl = null;
  }

  if (videoId && streamUrl && isNativeMediaUrl(streamUrl) && streamUrl !== storedStream) {
    await repairPlaybackRow(
      videoId,
      { stream_url: streamUrl, embed_url: embedUrl },
      identified.provider || "tube",
    );
  }

  return NextResponse.json(
    {
      streamUrl: isNativeMediaUrl(streamUrl) ? streamUrl : null,
      // Keep embed for non-tube hosts (YouTube, hosters). Tube embeds are omitted
      // so the client never iframes xnxx/xvideos/eporner/redtube.
      embedUrl: embedUrl && !isAdInjectingTubeUrl(embedUrl) ? embedUrl : null,
      fresh: fresh || Boolean(isNativeMediaUrl(streamUrl)),
      provider: identified.provider,
      sourceStatus,
      sourceUrl,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
