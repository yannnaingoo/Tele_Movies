import * as cheerio from "cheerio";
import { extractPlaybackFromHtml } from "@/lib/media/extractPlayback";
import { preferStableTubePlayback } from "@/lib/media/tubePlayback";
import {
  BATCH_LIMIT,
  SCRAPER_UA,
  type SourceCounts,
  type VideoCandidate,
} from "@/lib/scraper/types";
import { rejectionReason } from "@/lib/scraper/contentSafety";
import {
  beginRun,
  enqueueDiscoveredUrls,
  fetchUnprocessedBatch,
  finishRun,
  insertCandidate,
  markQueueProcessed,
  sourceExists,
} from "@/lib/scraper/repository";
import { createAdminDataClient } from "@/lib/supabase/server";

const JUNK_PATH_RE =
  /(account|login|register|signup|signin|tag\/|category\/|blog|live\/?$|search|about|contact|privacy|terms|\/css|\/js|feed|wp-admin|favicon|mailto:|javascript:)/i;

type ListingCfg = {
  item_selector?: string;
  link_attr?: string;
  url_regex?: string;
  url_template?: string;
  same_host_only?: boolean;
  path_regex?: string;
};

type DetailCfg = {
  title_selector?: string;
  title_attr?: string;
  description_selector?: string;
  description_attr?: string;
  thumbnail_selector?: string;
  thumbnail_attr?: string;
  stream_selector?: string;
  stream_attr?: string;
  embed_selector?: string;
  embed_attr?: string;
};

function asStr(value: unknown): string | null {
  if (value == null) return null;
  const text = String(value).trim();
  return text || null;
}

function absolute(base: string, value?: string | null): string | null {
  if (!value?.trim()) return null;
  try {
    if (value.startsWith("//")) {
      const scheme = new URL(base).protocol || "https:";
      return `${scheme}${value}`;
    }
    return new URL(value, base).toString();
  } catch {
    return null;
  }
}

function sameHost(a: string, b: string): boolean {
  try {
    return new URL(a).hostname.replace(/^www\./i, "") === new URL(b).hostname.replace(/^www\./i, "");
  } catch {
    return false;
  }
}

async function fetchHtml(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      method: "GET",
      redirect: "follow",
      cache: "no-store",
      headers: {
        "User-Agent": SCRAPER_UA,
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) return null;
    return await response.text();
  } catch {
    return null;
  }
}

function resolveField(
  // cheerio load() API
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  $: any,
  selector?: string | null,
  attr?: string | null,
): string | null {
  const sel = asStr(selector);
  if (!sel) return null;
  try {
    const node = $(sel).first();
    if (!node.length) return null;
    const attrName = asStr(attr);
    if (attrName) return asStr(node.attr(attrName));
    if (node.is("meta")) return asStr(node.attr("content") || node.attr("value"));
    return asStr(node.text());
  } catch {
    return null;
  }
}

function extractListingUrls(
  html: string,
  listingUrl: string,
  listingCfg: ListingCfg,
): string[] {
  const $ = cheerio.load(html);
  const itemSelector = asStr(listingCfg.item_selector);
  if (!itemSelector) return [];

  const linkAttr = asStr(listingCfg.link_attr) || "href";
  const urlRegex = asStr(listingCfg.url_regex);
  const urlTemplate = asStr(listingCfg.url_template);
  const sameHostOnly = listingCfg.same_host_only !== false;
  const pathRegex = asStr(listingCfg.path_regex);

  let compiledUrl: RegExp | null = null;
  let compiledPath: RegExp | null = null;
  try {
    compiledUrl = urlRegex ? new RegExp(urlRegex) : null;
  } catch {
    return [];
  }
  try {
    compiledPath = pathRegex ? new RegExp(pathRegex) : null;
  } catch {
    return [];
  }

  const urls: string[] = [];
  let nodes: ReturnType<typeof $> ;
  try {
    nodes = $(itemSelector);
  } catch {
    return [];
  }

  nodes.each((_, el) => {
    const node = $(el);
    let raw = asStr(node.attr(linkAttr));
    if (!raw && linkAttr === "href") raw = asStr(node.attr("href"));
    if (!raw) return;

    let candidate = raw;
    if (compiledUrl) {
      const match = compiledUrl.exec(raw);
      if (!match) return;
      if (urlTemplate) {
        candidate = urlTemplate;
        for (let i = 1; i < match.length; i += 1) {
          candidate = candidate.replace(`{${i}}`, match[i] || "");
        }
        candidate = candidate.replace("{0}", match[0]);
      } else {
        candidate = match[1] || match[0];
      }
    }

    const abs = absolute(listingUrl, candidate);
    if (!abs) return;
    if (sameHostOnly && !sameHost(listingUrl, abs)) return;
    if (compiledPath) {
      const path = new URL(abs).pathname || "/";
      if (!compiledPath.test(path)) return;
    } else if (!compiledUrl) {
      const parsed = new URL(abs);
      const pathAndQuery = `${parsed.pathname}?${parsed.search}`;
      if (JUNK_PATH_RE.test(pathAndQuery) || abs.replace(/\/$/, "") === listingUrl.replace(/\/$/, "")) {
        return;
      }
    }

    if (pathRegex && pathRegex.includes("\\d+")) {
      const parsed = new URL(abs);
      const path = `${parsed.pathname.replace(/\/$/, "")}/`;
      urls.push(`${parsed.protocol}//${parsed.host}${path}`);
    } else {
      urls.push(abs);
    }
  });

  return [...new Set(urls)];
}

function extractDetail(
  html: string,
  url: string,
  sourceName: string,
  detailCfg: DetailCfg,
  fallbacks: Record<string, unknown>,
): VideoCandidate | null {
  const $ = cheerio.load(html);
  let title =
    resolveField($, detailCfg.title_selector, detailCfg.title_attr) ||
    asStr($("meta[property='og:title']").attr("content")) ||
    asStr($("meta[name='twitter:title']").attr("content")) ||
    asStr($("title").text()?.split(" - ")[0]);
  if (!title) return null;

  const description =
    resolveField($, detailCfg.description_selector, detailCfg.description_attr) || "";
  let thumbnail = absolute(
    url,
    resolveField($, detailCfg.thumbnail_selector, detailCfg.thumbnail_attr),
  );
  if (!thumbnail && fallbacks.thumbnail_heuristics !== false) {
    thumbnail =
      absolute(url, $("meta[property='og:image']").attr("content")) ||
      absolute(url, $("video").attr("poster")) ||
      null;
  }

  let streamUrl = absolute(
    url,
    resolveField($, detailCfg.stream_selector, detailCfg.stream_attr),
  );
  let embedUrl = absolute(url, resolveField($, detailCfg.embed_selector, detailCfg.embed_attr));

  if ((!streamUrl || !embedUrl) && fallbacks.playback_heuristics !== false) {
    const extracted = extractPlaybackFromHtml(html, url);
    if (!streamUrl) streamUrl = extracted.streamUrl;
    if (!embedUrl) embedUrl = extracted.embedUrl;
  }

  const stable = preferStableTubePlayback({
    sourceUrl: url,
    streamUrl,
    embedUrl,
  });

  return {
    sourceName,
    sourceUrl: url,
    title,
    description,
    thumbnailUrl: thumbnail,
    streamUrl: stable.streamUrl,
    embedUrl: stable.embedUrl,
  };
}

export async function processHtmlSource(options: {
  sourceId: string;
  sourceName: string;
  listingUrl: string;
  selectors: Record<string, unknown>;
  maxDetailPages?: number | null;
  categorySlugs?: string[];
  categoryNames?: Record<string, string> | null;
}): Promise<SourceCounts> {
  const db = await createAdminDataClient();
  const counts: SourceCounts = {
    discovered_count: 0,
    inserted_count: 0,
    rejected_count: 0,
    failed_count: 0,
    skipped_existing: 0,
    queue_processed: 0,
  };

  const listingCfg = (options.selectors.listing || {}) as ListingCfg;
  const detailCfg = (options.selectors.detail || {}) as DetailCfg;
  const fallbacks = (options.selectors.fallbacks || {}) as Record<string, unknown>;
  const batchLimit = Math.max(
    1,
    Math.min(Number(options.maxDetailPages || BATCH_LIMIT) || BATCH_LIMIT, BATCH_LIMIT),
  );

  const runId = await beginRun(db, options.sourceName);

  try {
    const listingHtml = await fetchHtml(options.listingUrl);
    const discovered = listingHtml
      ? extractListingUrls(listingHtml, options.listingUrl, listingCfg)
      : [];
    await enqueueDiscoveredUrls(db, options.sourceName, discovered);

    const batch = await fetchUnprocessedBatch(db, options.sourceName, batchLimit);
    for (const item of batch) {
      counts.discovered_count += 1;
      let errorMessage: string | null = null;
      try {
        if (await sourceExists(db, item.source_url)) {
          counts.skipped_existing += 1;
        } else {
          const detailHtml = await fetchHtml(item.source_url);
          if (!detailHtml) {
            counts.failed_count += 1;
            errorMessage = "detail fetch failed";
          } else {
            const candidate = extractDetail(
              detailHtml,
              item.source_url,
              options.sourceName,
              detailCfg,
              fallbacks,
            );
            if (!candidate) {
              counts.failed_count += 1;
              errorMessage = "detail parse returned no candidate";
            } else {
              const reason = rejectionReason(candidate);
              if (reason) {
                counts.rejected_count += 1;
                errorMessage = reason;
              } else {
                await insertCandidate(
                  db,
                  candidate,
                  options.categorySlugs || [],
                  options.categoryNames,
                );
                counts.inserted_count += 1;
              }
            }
          }
        }
      } catch (error) {
        counts.failed_count += 1;
        errorMessage = error instanceof Error ? error.message : "processing failed";
      }
      await markQueueProcessed(db, item.id, errorMessage).catch(() => undefined);
      counts.queue_processed += 1;
    }
  } catch {
    counts.failed_count += 1;
  } finally {
    if (runId) {
      await finishRun(db, runId, {
        discovered_count: counts.discovered_count,
        inserted_count: counts.inserted_count,
        rejected_count: counts.rejected_count,
        failed_count: counts.failed_count,
      }).catch(() => undefined);
    }
  }

  return counts;
}
