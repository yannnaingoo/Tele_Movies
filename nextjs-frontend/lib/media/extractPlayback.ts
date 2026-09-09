import * as cheerio from "cheerio";
import { BROWSER_UA, isPrivateHost, refererForMedia } from "@/lib/media/referer";
import {
  buildEpornerEmbedUrl,
  extractEpornerId,
  isAdInjectingTubeUrl,
  isEpornerUrl,
} from "@/lib/media/tubePlayback";
import { isRedTubeUrl } from "@/lib/media/redtube";
import { isXVideosFamilyUrl } from "@/lib/media/xvideos";

const PLAYBACK_URL_RE =
  /(?<url>https?:\/\/[^\s"'<>]+(?:\.m3u8|\.mp4)(?:\?[^\s"'<>]*)?)/gi;
const PROTOCOL_RELATIVE_MEDIA_RE =
  /(?<url>\/\/[^\s"'<>]+(?:\.m3u8|\.mp4)(?:\?[^\s"'<>]*)?)/gi;
const SET_VIDEO_HLS_RE =
  /html5player\.setVideoHLS\(\s*['"](?<url>https?:\/\/[^'"]+)['"]\s*\)/i;
const SET_VIDEO_HIGH_RE =
  /html5player\.setVideoUrlHigh\(\s*['"](?<url>https?:\/\/[^'"]+)['"]\s*\)/i;
const SET_VIDEO_LOW_RE =
  /html5player\.setVideoUrlLow\(\s*['"](?<url>https?:\/\/[^'"]+)['"]\s*\)/i;
const VIDEO_URL_JSON_RE = /"videoUrl"\s*:\s*"(?<url>https?:[^"]+)"/gi;
const EPORNER_DLOAD_RE =
  /(?:https?:\/\/(?:www\.)?eporner\.com)?\/dload\/(?<id>[a-zA-Z0-9]+)\/(?<quality>\d+p)\/[^\s"'<>]+/gi;
const EPORNER_HASH_RE =
  /(?:xhr\/video\/[a-zA-Z0-9]+[^"'?\s]*[?&]hash=|hash["']?\s*[:=]\s*["'])(?<hash>[a-f0-9]{8,})/i;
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

function unescapeJsonUrl(value: string): string {
  return value.replace(/\\u0026/gi, "&").replace(/\\u002f/gi, "/").replace(/\\\//g, "/");
}

export function looksLikeHls(url: string): boolean {
  const lower = url.toLowerCase();
  return lower.includes(".m3u8") || lower.includes("application/vnd.apple.mpegurl");
}

export function looksLikeDirectMedia(url: string): boolean {
  const path = url.split("?")[0]?.toLowerCase() ?? "";
  return /\.(mp4|webm|ogg|ogv|mov|m4v)$/i.test(path);
}

export function isNativeMediaUrl(url?: string | null): boolean {
  if (!url?.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    if (!["http:", "https:"].includes(parsed.protocol)) return false;
    if (looksLikeHls(parsed.href) || looksLikeDirectMedia(parsed.href)) return true;
    const host = parsed.hostname.toLowerCase();
    if (/xvideos-cdn|xv-cdn|cdn77\.xvideos|xnxx-cdn|xnxcdn|rdtcdn|redtubecdn|rttcdn/i.test(host)) {
      return true;
    }
    if (/\/dload\//i.test(parsed.pathname) && host.includes("eporner")) return true;
    return false;
  } catch {
    return false;
  }
}

function qualityRank(url: string): number {
  const match = /(\d{3,4})p/i.exec(url);
  if (match) return Number(match[1]);
  if (looksLikeHls(url)) return 10_000;
  if (/high|hd/i.test(url)) return 720;
  if (/low|mobile/i.test(url)) return 240;
  return 480;
}

function pickBest(urls: Array<string | null | undefined>): string | null {
  const unique = [...new Set(urls.filter((u): u is string => Boolean(u && isNativeMediaUrl(u))))];
  if (!unique.length) return null;
  unique.sort((a, b) => qualityRank(b) - qualityRank(a));
  return unique[0] ?? null;
}

export type ExtractedPlayback = {
  streamUrl: string | null;
  embedUrl: string | null;
};

function collectHtml5PlayerStreams(html: string): string[] {
  const found: string[] = [];
  const hls = SET_VIDEO_HLS_RE.exec(html)?.groups?.url;
  const high = SET_VIDEO_HIGH_RE.exec(html)?.groups?.url;
  const low = SET_VIDEO_LOW_RE.exec(html)?.groups?.url;
  if (hls) found.push(hls);
  if (high) found.push(high);
  if (low) found.push(low);
  return found;
}

function collectJsonVideoUrls(html: string): string[] {
  const found: string[] = [];
  for (const match of html.matchAll(VIDEO_URL_JSON_RE)) {
    const raw = match.groups?.url;
    if (!raw) continue;
    const url = unescapeJsonUrl(raw);
    if (url.startsWith("http")) found.push(url);
  }
  return found;
}

function collectEpornerDownloads(html: string, pageUrl: string): string[] {
  const found: string[] = [];
  for (const match of html.matchAll(EPORNER_DLOAD_RE)) {
    const abs = absolute(pageUrl, match[0]);
    if (abs) found.push(abs);
  }
  return found;
}

function collectGenericMedia(html: string, pageUrl: string): string[] {
  const found: string[] = [];
  for (const match of html.matchAll(PLAYBACK_URL_RE)) {
    const url = match.groups?.url;
    if (url && (isNativeMediaUrl(url) || !isAdInjectingTubeUrl(url))) found.push(url);
  }
  for (const match of html.matchAll(PROTOCOL_RELATIVE_MEDIA_RE)) {
    const abs = absolute(pageUrl, match.groups?.url);
    if (abs && (isNativeMediaUrl(abs) || !isAdInjectingTubeUrl(abs))) found.push(abs);
  }
  return found;
}

/** Extract native HLS/MP4 plus any iframe URL from a source/embed page. */
export function extractPlaybackFromHtml(html: string, pageUrl: string): ExtractedPlayback {
  const $ = cheerio.load(html);
  let embedUrl: string | null = null;

  const video = $("video[data-original-src], video source[src], video[src]").first();
  const videoSrc = video.length
    ? absolute(
        pageUrl,
        video.attr("data-original-src") ||
          video.attr("src") ||
          video.find("source[src]").attr("src") ||
          null,
      )
    : null;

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

  if (!embedUrl) {
    const iframeMatch = IFRAME_SRC_RE.exec(html);
    if (iframeMatch?.groups?.url) embedUrl = iframeMatch.groups.url;
  }

  const streamUrl = pickBest([
    ...collectHtml5PlayerStreams(html),
    ...collectJsonVideoUrls(html),
    ...collectEpornerDownloads(html, pageUrl),
    videoSrc && isNativeMediaUrl(videoSrc) ? videoSrc : null,
    ...collectGenericMedia(html, pageUrl),
  ]);

  return { streamUrl, embedUrl };
}

async function resolveEpornerXhr(html: string, pageUrl: string): Promise<string | null> {
  const id = extractEpornerId(pageUrl);
  if (!id) return null;
  const hash = EPORNER_HASH_RE.exec(html)?.groups?.hash;
  if (!hash) return null;

  const xhrUrl = `https://www.eporner.com/xhr/video/${id}?domain=www.eporner.com&hash=${hash}&fallback=false`;
  try {
    const response = await fetch(xhrUrl, {
      method: "GET",
      redirect: "follow",
      cache: "no-store",
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "application/json,text/plain,*/*",
        Referer: refererForMedia(new URL(pageUrl), pageUrl),
        "X-Requested-With": "XMLHttpRequest",
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as unknown;
    const blob = JSON.stringify(data);
    const urls: string[] = [];
    for (const match of blob.matchAll(/https?:[^"\\]+/g)) {
      const url = unescapeJsonUrl(match[0]);
      if (looksLikeHls(url) || looksLikeDirectMedia(url)) urls.push(url);
    }
    return pickBest(urls);
  } catch {
    return null;
  }
}

/**
 * Re-fetch a source/embed page and extract a fresh native stream URL.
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
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    return { streamUrl: null, embedUrl: null, status: response.status };
  }

  const html = await response.text();
  const extracted = extractPlaybackFromHtml(html, parsed.toString());

  if (!extracted.streamUrl && isEpornerUrl(parsed.toString())) {
    extracted.streamUrl = await resolveEpornerXhr(html, parsed.toString());
  }

  if (!extracted.embedUrl) {
    if (isEpornerUrl(parsed.toString())) {
      extracted.embedUrl = buildEpornerEmbedUrl(parsed.toString());
    }
  }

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

export function tubePageCandidates(input: {
  sourceUrl?: string | null;
  streamUrl?: string | null;
  embedUrl?: string | null;
}): string[] {
  const pages: string[] = [];
  for (const value of [input.sourceUrl, input.embedUrl, input.streamUrl]) {
    if (!value?.trim()) continue;
    if (isNativeMediaUrl(value)) continue;
    try {
      const url = new URL(value.trim());
      if (!["http:", "https:"].includes(url.protocol)) continue;
      if (
        isAdInjectingTubeUrl(url.href) ||
        isXVideosFamilyUrl(url.href) ||
        isRedTubeUrl(url.href) ||
        isEpornerUrl(url.href)
      ) {
        pages.push(url.href);
      } else if (input.sourceUrl === value) {
        pages.push(url.href);
      }
    } catch {
      /* skip */
    }
  }
  return [
    ...new Set([
      ...pages.filter((p) => isAdInjectingTubeUrl(p)),
      ...pages.filter((p) => !isAdInjectingTubeUrl(p)),
    ]),
  ];
}
