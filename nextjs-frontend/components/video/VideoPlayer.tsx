"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Hls from "hls.js";
import { clampSmartlinkClicks, extractSmartlinkUrl } from "@/lib/ads/smartlink";
import { SmartlinkClickInterceptor } from "@/components/ads/SmartlinkClickInterceptor";
import { VpnNoticeGate } from "@/components/video/VpnNoticeGate";
import { isEpornerUrl, preferStableTubePlayback } from "@/lib/media/tubePlayback";
import { isRedTubeUrl } from "@/lib/media/redtube";
import { isXVideosFamilyUrl } from "@/lib/media/xvideos";

type Props = {
  videoId?: string;
  streamUrl?: string | null;
  embedUrl?: string | null;
  sourceUrl?: string | null;
  title: string;
  smartlinkUrl?: string | null;
  smartlinkClickThreshold?: number | null;
};

type SourceKind = "embed" | "hls" | "file" | "none";
type PickedSource = { kind: SourceKind; url: string | null };

/** Treat clips at/under this length as teasers and fall back to embed. */
const SHORT_CLIP_SECONDS = 20;

const EMBED_HOST_HINTS = [
  "youtube.com",
  "youtu.be",
  "youtube-nocookie.com",
  "ok.ru",
  "odnoklassniki.ru",
  "doodstream",
  "dood.",
  "streamtape",
  "streamsb",
  "streamlare",
  "streamwish",
  "filemoon",
  "voe.sx",
  "vidmoly",
  "mp4upload",
  "mixdrop",
  "upstream.to",
  "t.me",
  "telegram.org",
  "iframe.",
  "embed.",
  "player.",
  "xnxx.com",
  "xvideos.com",
  "redtube.com",
  "eporner.com",
];

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function looksLikeHls(url: string): boolean {
  const lower = url.toLowerCase();
  return lower.includes(".m3u8") || lower.includes("application/vnd.apple.mpegurl");
}

function looksLikeDirectMedia(url: string): boolean {
  const path = url.split("?")[0]?.toLowerCase() ?? "";
  return /\.(mp4|webm|ogg|ogv|mov|m4v)$/i.test(path);
}

function looksLikeEmbed(url: string): boolean {
  if (!isHttpUrl(url)) return false;
  if (looksLikeHls(url) || looksLikeDirectMedia(url)) return false;

  try {
    const parsed = new URL(url);
    const hostPath = `${parsed.hostname}${parsed.pathname}`.toLowerCase();
    if (EMBED_HOST_HINTS.some((hint) => hostPath.includes(hint))) return true;
    if (/\/(embed|e|v|player|watch|videoembed|embedframe)\b/i.test(parsed.pathname)) return true;
  } catch {
    return false;
  }

  return !looksLikeDirectMedia(url) && !looksLikeHls(url);
}

/** Same-site WP upload + offsite adult embed → stream is usually a short teaser. */
function isLikelyTrailerStream(streamUrl: string, embedUrl?: string | null): boolean {
  if (!embedUrl) return false;
  try {
    const stream = new URL(streamUrl);
    const embed = new URL(embedUrl);
    const embedKey = `${embed.hostname}${embed.pathname}`.toLowerCase();
    const isAdultEmbed =
      /xnxx|xvideos|redtube|eporner|pornhub|spankbang|xhamster|embed\.|embedframe|embed\//i.test(
        embedKey,
      );
    const path = stream.pathname.toLowerCase();
    const isWpUpload = /\/wp-content\/uploads\//i.test(path);
    const namedTeaser = /trailer|preview|teaser|sample|promo/i.test(path);
    return isAdultEmbed && (isWpUpload || namedTeaser);
  } catch {
    return false;
  }
}

function toEmbedSrc(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "");

    if ((host === "youtube.com" || host === "m.youtube.com") && parsed.pathname === "/watch") {
      const id = parsed.searchParams.get("v");
      if (id) return `https://www.youtube.com/embed/${id}`;
    }
    if (host === "youtu.be") {
      const id = parsed.pathname.replace(/^\//, "");
      if (id) return `https://www.youtube.com/embed/${id}`;
    }

    const stable = preferStableTubePlayback({ sourceUrl: url, embedUrl: url });
    if (stable.isStable && stable.embedUrl) return stable.embedUrl;
  } catch {
    /* keep original */
  }
  return url;
}

function pickSources(
  streamUrl?: string | null,
  embedUrl?: string | null,
  sourceUrl?: string | null,
): PickedSource {
  const stable = preferStableTubePlayback({ sourceUrl, streamUrl, embedUrl });
  const stream = stable.isStable ? null : streamUrl?.trim() || null;
  const embed = (stable.isStable ? stable.embedUrl : embedUrl)?.trim() || null;

  // Prefer adult embeds over same-site trailer MP4s (common on aggregator WP sites).
  if (stream && embed && isLikelyTrailerStream(stream, embed)) {
    return { kind: "embed", url: toEmbedSrc(embed) };
  }

  if (stable.isStable && embed) {
    return { kind: "embed", url: toEmbedSrc(embed) };
  }

  if (stream) {
    if (looksLikeHls(stream)) return { kind: "hls", url: stream };
    if (looksLikeDirectMedia(stream)) return { kind: "file", url: stream };
  }

  if (embed) {
    if (looksLikeHls(embed)) return { kind: "hls", url: embed };
    if (looksLikeDirectMedia(embed)) return { kind: "file", url: embed };
    return { kind: "embed", url: toEmbedSrc(embed) };
  }

  if (stream) {
    if (looksLikeEmbed(stream)) return { kind: "embed", url: toEmbedSrc(stream) };
    return { kind: "file", url: stream };
  }

  return { kind: "none", url: null };
}

function proxyStreamSrc(remote: string, sourceUrl?: string | null): string {
  if (!isHttpUrl(remote)) return remote;
  try {
    const host = new URL(remote).hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || remote.includes("/api/proxy-stream")) {
      return remote;
    }
  } catch {
    return remote;
  }
  const params = new URLSearchParams({ url: remote });
  if (sourceUrl && isHttpUrl(sourceUrl)) params.set("referer", sourceUrl);
  return `/api/proxy-stream?${params.toString()}`;
}

function EmbedFrame({ src, title }: { src: string; title: string }) {
  const softReferrer =
    isRedTubeUrl(src) || isXVideosFamilyUrl(src) || isEpornerUrl(src);
  return (
    <iframe
      className="aspect-video w-full rounded-xl bg-black"
      src={src}
      title={title}
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
      allowFullScreen
      // Tube embeds are sensitive to strict referrer truncation in some browsers.
      referrerPolicy={softReferrer ? "origin" : "strict-origin-when-cross-origin"}
      loading="eager"
    />
  );
}

function HlsVideo({
  src,
  title,
  onFail,
}: {
  src: string;
  title: string;
  onFail: (reason: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let hls: Hls | null = null;
    let failed = false;
    const fail = (reason: string) => {
      if (failed) return;
      failed = true;
      console.warn("[VideoPlayer] HLS fail → fallback", { src, reason });
      onFail(reason);
    };

    const onMeta = () => {
      const duration = video.duration;
      if (Number.isFinite(duration) && duration > 0 && duration <= SHORT_CLIP_SECONDS) {
        fail(`short HLS duration ${duration.toFixed(1)}s`);
      }
    };

    video.addEventListener("loadedmetadata", onMeta);

    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = src;
    } else if (Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
      });
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        console.warn("[VideoPlayer] HLS error", {
          src,
          fatal: data.fatal,
          type: data.type,
          details: data.details,
          response: data.response
            ? { code: data.response.code, text: data.response.text }
            : undefined,
        });
        if (data.fatal) {
          fail(data.details || data.type || "fatal HLS error");
        }
      });
    } else {
      fail("HLS not supported");
    }

    return () => {
      video.removeEventListener("loadedmetadata", onMeta);
      hls?.destroy();
      video.removeAttribute("src");
      video.load();
    };
    // onFail is stable via useCallback in parent
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  return (
    <video
      ref={videoRef}
      className="aspect-video w-full rounded-xl bg-black"
      controls
      playsInline
      preload="metadata"
      title={title}
    />
  );
}

function FileVideo({
  src,
  title,
  remoteUrl,
  onFail,
}: {
  src: string;
  title: string;
  remoteUrl?: string | null;
  onFail: (reason: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const failedRef = useRef(false);

  useEffect(() => {
    failedRef.current = false;
  }, [src]);

  useEffect(() => {
    let cancelled = false;
    async function probe() {
      try {
        console.info("[VideoPlayer] probing media", { src, remoteUrl });
        const response = await fetch(src, {
          method: "GET",
          headers: { Range: "bytes=0-1" },
          cache: "no-store",
        });
        const contentType = response.headers.get("content-type") || "";
        const contentRange = response.headers.get("content-range") || "";
        const totalMatch = /\/(\d+)\s*$/.exec(contentRange);
        const totalBytes = totalMatch
          ? Number(totalMatch[1])
          : Number(response.headers.get("content-length") || 0);

        console.info("[VideoPlayer] media probe response", {
          status: response.status,
          ok: response.ok,
          contentType,
          totalBytes: totalBytes || undefined,
          proxyReferer: response.headers.get("x-proxy-referer") || undefined,
        });

        if (cancelled) return;
        if (!response.ok || contentType.includes("json")) {
          onFail(`probe HTTP ${response.status}`);
          return;
        }
        // Tiny payloads are almost always trailers / sample clips.
        if (totalBytes > 0 && totalBytes < 500_000) {
          onFail(`tiny file ${totalBytes} bytes`);
        }
      } catch (error) {
        console.warn("[VideoPlayer] media probe failed", error);
        if (!cancelled) onFail(error instanceof Error ? error.message : "probe failed");
      }
    }
    void probe();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, remoteUrl]);

  const failOnce = (reason: string) => {
    if (failedRef.current) return;
    failedRef.current = true;
    // Use warn (not error): expected stream→embed fallback must not trip the Next.js error overlay.
    console.warn("[VideoPlayer] file fail → fallback", { src, remoteUrl, reason });
    onFail(reason);
  };

  return (
    <video
      ref={videoRef}
      className="aspect-video w-full rounded-xl bg-black"
      controls
      playsInline
      preload="metadata"
      title={title}
      src={src}
      onLoadedMetadata={(event) => {
        const duration = event.currentTarget.duration;
        if (Number.isFinite(duration) && duration > 0 && duration <= SHORT_CLIP_SECONDS) {
          failOnce(`short duration ${duration.toFixed(1)}s`);
        }
      }}
      onError={() => failOnce("video element error")}
    >
      Your browser cannot play this video.
    </video>
  );
}

export function VideoPlayer({
  videoId,
  streamUrl,
  embedUrl,
  sourceUrl,
  title,
  smartlinkUrl,
  smartlinkClickThreshold,
}: Props) {
  const initial = preferStableTubePlayback({ sourceUrl, streamUrl, embedUrl });
  const [liveStream, setLiveStream] = useState(initial.streamUrl);
  const [liveEmbed, setLiveEmbed] = useState(initial.embedUrl);
  const [forceEmbed, setForceEmbed] = useState(initial.isStable);
  const [resolving, setResolving] = useState(
    Boolean(!initial.isStable && (videoId || sourceUrl)),
  );

  const smartlink = (() => {
    const url = extractSmartlinkUrl(smartlinkUrl);
    if (!url) return null;
    return {
      url,
      clickThreshold: clampSmartlinkClicks(smartlinkClickThreshold),
    };
  })();

  useEffect(() => {
    const next = preferStableTubePlayback({ sourceUrl, streamUrl, embedUrl });
    setLiveStream(next.streamUrl);
    setLiveEmbed(next.embedUrl);
    setForceEmbed(next.isStable);
    setResolving(Boolean(!next.isStable && (videoId || sourceUrl)));
  }, [streamUrl, embedUrl, videoId, sourceUrl]);

  // Fresh extraction on watch — tube providers use stable embeds (no CDN proxy).
  useEffect(() => {
    let cancelled = false;
    async function resolve() {
      const stable = preferStableTubePlayback({ sourceUrl, streamUrl, embedUrl });
      if (stable.isStable && stable.embedUrl) {
        setLiveStream(null);
        setLiveEmbed(stable.embedUrl);
        setForceEmbed(true);
        setResolving(false);
        return;
      }

      if (!videoId && !sourceUrl) {
        setResolving(false);
        return;
      }
      setResolving(true);
      try {
        const params = new URLSearchParams();
        if (videoId) params.set("videoId", videoId);
        else if (sourceUrl) params.set("sourceUrl", sourceUrl);
        const response = await fetch(`/api/resolve-stream?${params.toString()}`, {
          cache: "no-store",
        });
        const data = (await response.json()) as {
          streamUrl?: string | null;
          embedUrl?: string | null;
          fresh?: boolean;
          error?: string;
          provider?: string;
        };
        console.info("[VideoPlayer] resolve-stream", {
          status: response.status,
          fresh: data.fresh,
          provider: data.provider,
          streamUrl: data.streamUrl || null,
          embedUrl: data.embedUrl || null,
          error: data.error,
        });
        if (cancelled) return;
        const resolved = preferStableTubePlayback({
          sourceUrl,
          streamUrl: "streamUrl" in data ? data.streamUrl ?? null : streamUrl,
          embedUrl: "embedUrl" in data ? data.embedUrl ?? null : embedUrl,
        });
        if (resolved.isStable) {
          setLiveStream(null);
          setLiveEmbed(resolved.embedUrl);
          setForceEmbed(true);
          return;
        }
        if ("streamUrl" in data) setLiveStream(data.streamUrl ?? null);
        if ("embedUrl" in data) setLiveEmbed(data.embedUrl ?? null);
      } catch (error) {
        console.warn("[VideoPlayer] resolve-stream failed", error);
      } finally {
        if (!cancelled) setResolving(false);
      }
    }
    void resolve();
    return () => {
      cancelled = true;
    };
  }, [videoId, sourceUrl, streamUrl, embedUrl]);

  const source = pickSources(liveStream, liveEmbed, sourceUrl);
  const embedFallback =
    liveEmbed && looksLikeEmbed(liveEmbed) ? toEmbedSrc(liveEmbed) : liveEmbed ? toEmbedSrc(liveEmbed) : null;

  useEffect(() => {
    console.info("[VideoPlayer] source decision", {
      title,
      resolving,
      forceEmbed,
      streamUrl: liveStream,
      embedUrl: liveEmbed,
      sourceUrl: sourceUrl || null,
      kind: forceEmbed && embedFallback ? "embed" : source.kind,
      resolvedUrl: forceEmbed && embedFallback ? embedFallback : source.url,
      smartlink: smartlink?.url || null,
      smartlinkClicks: smartlink?.clickThreshold ?? null,
    });
  }, [
    title,
    resolving,
    forceEmbed,
    liveStream,
    liveEmbed,
    sourceUrl,
    source.kind,
    source.url,
    embedFallback,
    smartlink?.url,
    smartlink?.clickThreshold,
  ]);

  const fallBackToEmbed = useCallback((reason: string) => {
    if (!embedFallback) {
      console.warn("[VideoPlayer] no embed fallback available", { reason });
      return;
    }
    console.warn("[VideoPlayer] falling back to embed", { reason, embedFallback });
    setForceEmbed(true);
  }, [embedFallback]);

  const wrapPlayer = (node: ReactNode) => (
    <VpnNoticeGate>
      <div className="relative w-full">
        {node}
        {smartlink ? <SmartlinkClickInterceptor config={smartlink} /> : null}
      </div>
    </VpnNoticeGate>
  );

  if (forceEmbed && embedFallback) {
    return wrapPlayer(<EmbedFrame src={embedFallback} title={title} />);
  }

  if (source.kind === "embed" && source.url) {
    return wrapPlayer(<EmbedFrame src={source.url} title={title} />);
  }

  if (source.kind === "hls" && source.url) {
    return wrapPlayer(
      <HlsVideo
        src={proxyStreamSrc(source.url, sourceUrl)}
        title={title}
        onFail={fallBackToEmbed}
      />,
    );
  }

  if (source.kind === "file" && source.url) {
    return wrapPlayer(
      <FileVideo
        src={proxyStreamSrc(source.url, sourceUrl)}
        title={title}
        remoteUrl={source.url}
        onFail={fallBackToEmbed}
      />,
    );
  }

  if (embedFallback) {
    return wrapPlayer(<EmbedFrame src={embedFallback} title={title} />);
  }

  return (
    <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
      <p className="text-sm text-zinc-400">Video currently unavailable.</p>
      <p className="text-xs text-zinc-500">
        No playable <code>stream_url</code> or <code>embed_url</code> on this video.
        {resolving ? " Still resolving a fresh link…" : null}
      </p>
    </div>
  );
}
