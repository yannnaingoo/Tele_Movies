import { NextRequest, NextResponse } from "next/server";
import {
  isPrivateHost,
  refererForMedia,
  upstreamMediaHeaders,
} from "@/lib/media/referer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function looksLikeHlsPlaylist(url: URL, contentType: string): boolean {
  const path = url.pathname.toLowerCase();
  const type = contentType.toLowerCase();
  return (
    path.endsWith(".m3u8") ||
    type.includes("application/vnd.apple.mpegurl") ||
    type.includes("application/x-mpegurl") ||
    type.includes("audio/mpegurl")
  );
}

/** Rewrite absolute/relative HLS segment URIs so they also go through this proxy. */
function rewriteM3u8(body: string, playlistUrl: URL, referer: string): string {
  return body
    .split("\n")
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) {
        // EXT-X-KEY / EXT-X-MAP URI="..."
        if (/URI="/i.test(line)) {
          return line.replace(/URI="([^"]+)"/gi, (_m, uri: string) => {
            try {
              const abs = new URL(uri, playlistUrl).toString();
              const params = new URLSearchParams({ url: abs, referer });
              return `URI="/api/proxy-stream?${params.toString()}"`;
            } catch {
              return `URI="${uri}"`;
            }
          });
        }
        return line;
      }
      try {
        const abs = new URL(trimmed, playlistUrl).toString();
        const params = new URLSearchParams({ url: abs, referer });
        return `/api/proxy-stream?${params.toString()}`;
      } catch {
        return line;
      }
    })
    .join("\n");
}

/**
 * Proxy remote MP4/HLS media with a spoofed Referer and full Range support
 * so browsers can seek without hitting CDN hotlink protection from localhost.
 */
export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("url") ?? request.nextUrl.searchParams.get("u");
  const preferredReferer = request.nextUrl.searchParams.get("referer");

  if (!raw) {
    return NextResponse.json({ error: "Missing url query parameter" }, { status: 400 });
  }

  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return NextResponse.json({ error: "Invalid url" }, { status: 400 });
  }

  if (!["http:", "https:"].includes(target.protocol) || isPrivateHost(target.hostname)) {
    return NextResponse.json({ error: "URL not allowed" }, { status: 400 });
  }

  const referer = refererForMedia(target, preferredReferer);
  const range = request.headers.get("range");

  try {
    const upstream = await fetch(target.toString(), {
      method: "GET",
      redirect: "follow",
      cache: "no-store",
      headers: upstreamMediaHeaders(referer, range),
    });

    if (!upstream.ok && upstream.status !== 206) {
      let bodyPreview = "";
      try {
        bodyPreview = (await upstream.clone().text()).slice(0, 240);
      } catch {
        /* ignore */
      }
      console.error("[proxy-stream] upstream failed", {
        url: target.toString(),
        referer,
        status: upstream.status,
        statusText: upstream.statusText,
        contentType: upstream.headers.get("content-type"),
        bodyPreview: bodyPreview || undefined,
      });
      return NextResponse.json(
        {
          error: `Upstream returned ${upstream.status}`,
          referer,
          url: target.toString(),
          bodyPreview: bodyPreview || undefined,
        },
        { status: 502 },
      );
    }

    const contentType = upstream.headers.get("content-type") || "video/mp4";

    // Signed / tokenized playlists must not be cached; rewrite segment URLs through proxy.
    if (looksLikeHlsPlaylist(target, contentType) && upstream.body) {
      const text = await upstream.text();
      const rewritten = rewriteM3u8(text, target, referer);
      return new NextResponse(rewritten, {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.apple.mpegurl",
          "Cache-Control": "no-store, no-cache, must-revalidate",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    if (!upstream.body) {
      return NextResponse.json({ error: "Empty upstream body" }, { status: 502 });
    }

    const headers = new Headers();
    headers.set("Content-Type", contentType);
    headers.set("Accept-Ranges", "bytes");
    // Avoid caching teaser responses / expired signed URLs.
    headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("X-Proxy-Referer", referer);

    const contentLength = upstream.headers.get("content-length");
    if (contentLength) headers.set("Content-Length", contentLength);
    const contentRange = upstream.headers.get("content-range");
    if (contentRange) headers.set("Content-Range", contentRange);

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers,
    });
  } catch (error) {
    console.error("[proxy-stream] fetch error", {
      url: target.toString(),
      message: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to fetch media" },
      { status: 502 },
    );
  }
}
