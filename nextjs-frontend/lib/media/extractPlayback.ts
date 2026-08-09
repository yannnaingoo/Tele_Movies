import * as cheerio from "cheerio";
import { BROWSER_UA, isPrivateHost, refererForMedia } from "@/lib/media/referer";
import { preferStableTubePlayback } from "@/lib/media/tubePlayback";

const PLAYBACK_URL_RE =
  /(?<url>https?:\/\/[^\s"'<>]+(?:\.m3u8|\.mp4)(?:\?[^\s"'<>]*)?)/i;
const PROTOCOL_RELATIVE_MEDIA_RE =
  /(?<url>\/\/[^\s"'<>]+(?:\.m3u8|\.mp4)(?:\?[^\s"'<>]*)?)/i;
const SET_VIDEO_URL_RE =
  /html5player\.setVideoUrl(?:High|Low)\(["'](?<url>https?:\/\/[^"']+)["']/i;
const IFRAME_SRC_RE =
  /<iframe[^>]+(?:src|data-src)=["'](?<url>https?:\/\/[^"']+)["']/i;

function absolute(base: string, raw?: string | null): string | null {
  if (!raw?.trim()) return null;
  try {
    return new URL(raw.trim(), base).toString();
  } catch {
    return null;
  }
}

export type ExtractedPlayback = {
  streamUrl: string | null;
  embedUrl: string | null;
};

/** Mirror of Python `AuthorizedSourceScraper.extract_playback`. */
export function extractPlaybackFromHtml(html: string, pageUrl: string): ExtractedPlayback {
  const $ = cheerio.load(html);
  let streamUrl: string | null = null;
  let embedUrl: string | null = null;

  const video = $("video[data-original-src], video source[src], video[src]").first();
  if (video.length) {
    const raw =
      video.attr("data-original-src") ||
      video.attr("src") ||
      video.find("source[src]").attr("src") ||
      null;
    streamUrl = absolute(pageUrl, raw);
  }

  $("iframe[src], iframe[data-src]").each((_, el) => {
    if (embedUrl) return;
    const raw = $(el).attr("src") || $(el).attr("data-src");
    if (raw && !raw.startsWith("about:")) {
      embedUrl = absolute(pageUrl, raw);
    }
  });

  if (!embedUrl) {
    for (const selector of [
      "meta[itemprop='embedURL']",
      "meta[property='og:video:url']",
      "meta[property='og:video']",
      "meta[property='og:video:secure_url']",
    ]) {
      const content = $(selector).attr("content");
      const abs = absolute(pageUrl, content);
      if (abs) {
        embedUrl = abs;
        break;
      }
    }
  }

  if (!streamUrl) {
    const setMatch = SET_VIDEO_URL_RE.exec(html) || PLAYBACK_URL_RE.exec(html);
    if (setMatch?.groups?.url) {
      streamUrl = setMatch.groups.url;
    } else {
      const rel = PROTOCOL_RELATIVE_MEDIA_RE.exec(html);
      if (rel?.groups?.url) streamUrl = absolute(pageUrl, rel.groups.url);
    }
  }

  if (!embedUrl) {
    const iframeMatch = IFRAME_SRC_RE.exec(html);
    if (iframeMatch?.groups?.url) embedUrl = iframeMatch.groups.url;
  }

  // Tube providers: prefer official embeds over signed CDN streams.
  const stable = preferStableTubePlayback({
    sourceUrl: pageUrl,
    streamUrl,
    embedUrl,
  });
  if (stable.isStable) {
    streamUrl = stable.streamUrl;
    embedUrl = stable.embedUrl;
  }

  return { streamUrl, embedUrl };
}

/**
 * Re-fetch a source page and extract a fresh stream/embed URL.
 * Used so signed CDN tokens are not reused from stale DB rows.
 */
export async function resolvePlaybackFromSource(
  sourceUrl: string,
): Promise<ExtractedPlayback & { status: number }> {
  let parsed: URL;
  try {
    parsed = new URL(sourceUrl);
  } catch {
    throw new Error("Invalid source URL");
  }
  if (!["http:", "https:"].includes(parsed.protocol) || isPrivateHost(parsed.hostname)) {
    throw new Error("Source URL not allowed");
  }

  const referer = refererForMedia(parsed, sourceUrl);
  const response = await fetch(parsed.toString(), {
    method: "GET",
    redirect: "follow",
    cache: "no-store",
    headers: {
      "User-Agent": BROWSER_UA,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      Referer: referer,
      "Accept-Language": "en-US,en;q=0.9",
    },
  });

  if (!response.ok) {
    return { streamUrl: null, embedUrl: null, status: response.status };
  }

  const html = await response.text();
  const extracted = extractPlaybackFromHtml(html, parsed.toString());
  return { ...extracted, status: response.status };
}

/** Same-site WP upload + offsite adult embed → stream is usually a short teaser. */
export function isLikelyTrailerStream(streamUrl: string, embedUrl?: string | null): boolean {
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
