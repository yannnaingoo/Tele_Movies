import { buildEpornerEmbedUrl, preferEpornerStablePlayback } from "@/lib/media/tubePlayback";
import { buildRedTubeEmbedUrl, preferRedTubeStablePlayback } from "@/lib/media/redtube";
import { rejectionReason } from "@/lib/scraper/contentSafety";
import {
  beginRun,
  finishRun,
  insertCandidate,
  sourceExists,
} from "@/lib/scraper/repository";
import { SCRAPER_UA, type VideoCandidate } from "@/lib/scraper/types";
import { createAdminDataClient } from "@/lib/supabase/server";

const DEFAULT_QUERY = "asian";

function categoriesText(...parts: unknown[]): string {
  const labels: string[] = [];
  const blocked =
    /\b(minor|underage|schoolgirl|schoolboy|teen|rape|forced|incest|drugged|sleeping)\b/i;
  for (const part of parts) {
    if (part == null) continue;
    const values = typeof part === "string" ? part.split(",") : Array.isArray(part) ? part : [];
    for (const item of values) {
      let label = "";
      if (item && typeof item === "object") {
        const row = item as Record<string, unknown>;
        label = String(row.tag_name || row.name || row.tag || "").trim();
      } else {
        label = String(item ?? "").trim();
      }
      if (!label || blocked.test(label)) continue;
      if (!labels.includes(label)) labels.push(label);
    }
  }
  return labels.join(", ");
}

async function httpGetJson(url: string): Promise<Record<string, unknown>> {
  const response = await fetch(url, {
    method: "GET",
    redirect: "follow",
    cache: "no-store",
    headers: {
      "User-Agent": SCRAPER_UA,
      Accept: "application/json,text/plain,*/*",
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${url}`);
  }
  const data = (await response.json()) as unknown;
  if (!data || typeof data !== "object") throw new Error(`Expected JSON object from ${url}`);
  return data as Record<string, unknown>;
}

async function fetchEpornerCandidates(options: {
  query: string;
  perPage: number;
  page: number;
  categorySlugs: string[];
}): Promise<VideoCandidate[]> {
  const params = new URLSearchParams({
    query: options.query,
    per_page: String(options.perPage),
    page: String(options.page),
    order: "latest",
    thumbsize: "big",
    format: "json",
  });
  const payload = await httpGetJson(`https://www.eporner.com/api/v2/video/search/?${params}`);
  const videos = (payload.videos as unknown[]) || [];
  const candidates: VideoCandidate[] = [];

  for (const rowUnknown of videos) {
    if (!rowUnknown || typeof rowUnknown !== "object") continue;
    const row = rowUnknown as Record<string, unknown>;
    const videoId = String(row.id || "").trim();
    const title = String(row.title || "").trim();
    let sourceUrl = String(row.url || "").trim();
    let embedUrl = String(row.embed || row.embed_url || "").trim() || null;
    let thumbnailUrl: string | null = null;
    const thumb = row.default_thumb;
    if (thumb && typeof thumb === "object") {
      thumbnailUrl = String((thumb as { src?: string }).src || "").trim() || null;
    }
    if (!thumbnailUrl && Array.isArray(row.thumbs) && row.thumbs[0] && typeof row.thumbs[0] === "object") {
      thumbnailUrl = String((row.thumbs[0] as { src?: string }).src || "").trim() || null;
    }
    if (!sourceUrl && videoId) sourceUrl = `https://www.eporner.com/video-${videoId}/`;
    embedUrl =
      buildEpornerEmbedUrl(videoId, sourceUrl, embedUrl) ||
      embedUrl ||
      (videoId ? `https://www.eporner.com/embed/${videoId}/` : null);
    if (!title || !sourceUrl) continue;

    const categories = categoriesText(row.keywords, row.categories, row.tags);
    const bits = [
      videoId ? `EPorner ID: ${videoId}` : null,
      categories ? `Categories: ${categories}` : null,
      options.query ? `Search: ${options.query}` : null,
    ].filter(Boolean);

    const stable = preferEpornerStablePlayback({
      sourceUrl,
      streamUrl: null,
      embedUrl,
    });

    candidates.push({
      sourceName: "eporner-api",
      sourceUrl,
      title,
      description: bits.join(" | "),
      thumbnailUrl,
      streamUrl: stable.streamUrl,
      embedUrl: stable.embedUrl,
      categorySlugs: options.categorySlugs,
    });
  }
  return candidates;
}

async function fetchRedtubeCandidates(options: {
  query: string;
  perPage: number;
  page: number;
  categorySlugs: string[];
}): Promise<VideoCandidate[]> {
  const params = new URLSearchParams({
    data: "redtube.Videos.searchVideos",
    output: "json",
    search: options.query,
    thumbsize: "big",
    page: String(options.page),
  });
  const payload = await httpGetJson(`https://api.redtube.com/?${params}`);
  const rows = (payload.videos as unknown[]) || [];
  const candidates: VideoCandidate[] = [];

  for (const entry of rows.slice(0, options.perPage)) {
    if (!entry || typeof entry !== "object") continue;
    const row = (entry as { video?: Record<string, unknown> }).video;
    if (!row) continue;
    const videoId = String(row.video_id || row.id || "").trim();
    const title = String(row.title || "").trim();
    let sourceUrl = String(row.url || "").trim();
    const rawEmbed = String(row.embed_url || "").trim() || null;
    const thumbnailUrl = String(row.default_thumb || row.thumb || "").trim() || null;
    if (!sourceUrl && videoId) sourceUrl = `https://www.redtube.com/${videoId}`;
    const embedUrl =
      buildRedTubeEmbedUrl(videoId) ||
      (rawEmbed ? buildRedTubeEmbedUrl(rawEmbed) : null) ||
      buildRedTubeEmbedUrl(sourceUrl);
    if (!title || !sourceUrl) continue;

    const tags = Array.isArray(row.tags) ? row.tags : [];
    const tagNames = tags.map((tag) =>
      tag && typeof tag === "object"
        ? (tag as { tag_name?: string; name?: string }).tag_name ||
          (tag as { name?: string }).name
        : tag,
    );
    const categories = categoriesText(tagNames);
    const bits = [
      videoId ? `RedTube ID: ${videoId}` : null,
      categories ? `Categories: ${categories}` : null,
      options.query ? `Search: ${options.query}` : null,
    ].filter(Boolean);

    const stable = preferRedTubeStablePlayback({
      sourceUrl,
      streamUrl: null,
      embedUrl,
    });

    candidates.push({
      sourceName: "redtube-api",
      sourceUrl,
      title,
      description: bits.join(" | "),
      thumbnailUrl,
      streamUrl: stable.streamUrl,
      embedUrl: stable.embedUrl,
      categorySlugs: options.categorySlugs,
    });
  }
  return candidates;
}

export async function ingestApiCandidates(options: {
  query?: string;
  perPage?: number;
  page?: number;
  categorySlugs?: string[];
  categoryNames?: Record<string, string> | null;
  providers?: string[];
}): Promise<{
  fetched: number;
  inserted: number;
  skipped_existing: number;
  rejected: number;
  failed: number;
}> {
  const db = await createAdminDataClient();
  const query = (options.query || DEFAULT_QUERY).trim() || DEFAULT_QUERY;
  const perPage = Math.max(1, Math.min(options.perPage || 20, 60));
  const page = Math.max(1, options.page || 1);
  const categorySlugs = options.categorySlugs || [];
  const allowed = new Set(
    (options.providers || ["eporner", "redtube"]).map((p) => p.toLowerCase()),
  );

  const totals = {
    fetched: 0,
    inserted: 0,
    skipped_existing: 0,
    rejected: 0,
    failed: 0,
  };

  const jobs: Array<{ name: string; fetch: () => Promise<VideoCandidate[]> }> = [];
  if (allowed.has("eporner")) {
    jobs.push({
      name: "eporner-api",
      fetch: () => fetchEpornerCandidates({ query, perPage, page, categorySlugs }),
    });
  }
  if (allowed.has("redtube")) {
    jobs.push({
      name: "redtube-api",
      fetch: () => fetchRedtubeCandidates({ query, perPage, page, categorySlugs }),
    });
  }

  for (const job of jobs) {
    const runId = await beginRun(db, job.name);
    let inserted = 0;
    let skipped = 0;
    let rejected = 0;
    let failed = 0;
    let fetched = 0;
    try {
      const candidates = await job.fetch();
      fetched = candidates.length;
      for (const candidate of candidates) {
        try {
          if (await sourceExists(db, candidate.sourceUrl)) {
            skipped += 1;
            continue;
          }
          const reason = rejectionReason(candidate);
          if (reason) {
            rejected += 1;
            continue;
          }
          await insertCandidate(db, candidate, categorySlugs, options.categoryNames);
          inserted += 1;
        } catch {
          failed += 1;
        }
      }
    } catch {
      failed += 1;
    } finally {
      if (runId) {
        await finishRun(db, runId, {
          discovered_count: fetched,
          inserted_count: inserted,
          rejected_count: rejected,
          failed_count: failed,
        }).catch(() => undefined);
      }
    }
    totals.fetched += fetched;
    totals.inserted += inserted;
    totals.skipped_existing += skipped;
    totals.rejected += rejected;
    totals.failed += failed;
  }

  return totals;
}
