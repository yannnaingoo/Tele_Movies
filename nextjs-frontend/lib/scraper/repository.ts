import { createAdminDataClient } from "@/lib/supabase/server";
import { preferStableTubePlayback } from "@/lib/media/tubePlayback";
import type { VideoCandidate } from "@/lib/scraper/types";
import { BATCH_LIMIT } from "@/lib/scraper/types";

type Db = Awaited<ReturnType<typeof createAdminDataClient>>;

function slugify(title: string): string {
  const base =
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/[\s_-]+/g, "-")
      .slice(0, 110) || "video";
  return base;
}

function hashUrl(url: string): number {
  let h = 0;
  for (let i = 0; i < url.length; i += 1) {
    h = (h * 31 + url.charCodeAt(i)) >>> 0;
  }
  return h % 1_000_000;
}

export async function beginRun(db: Db, sourceName: string): Promise<string | null> {
  const { data, error } = await db
    .from("scrape_runs")
    .insert({ source_name: sourceName })
    .select("id")
    .single();
  if (error || !data) return null;
  return data.id as string;
}

export async function finishRun(
  db: Db,
  runId: string,
  counts: {
    discovered_count: number;
    inserted_count: number;
    rejected_count: number;
    failed_count: number;
  },
): Promise<void> {
  await db
    .from("scrape_runs")
    .update({ ...counts, completed_at: new Date().toISOString() })
    .eq("id", runId);
}

export async function sourceExists(db: Db, sourceUrl: string): Promise<boolean> {
  const { data } = await db.from("videos").select("id").eq("source_url", sourceUrl).limit(1);
  return Boolean(data?.length);
}

export async function ensureCategories(
  db: Db,
  slugs: string[],
  names?: Record<string, string> | null,
): Promise<void> {
  const cleaned = [
    ...new Set(
      slugs
        .map((s) => s.trim().toLowerCase())
        .filter((s) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)),
    ),
  ];
  if (!cleaned.length) return;

  const { data: existing } = await db.from("categories").select("slug").in("slug", cleaned);
  const have = new Set((existing ?? []).map((r) => r.slug as string));
  const missing = cleaned.filter((s) => !have.has(s));
  if (!missing.length) return;

  const { data: sortRows } = await db
    .from("categories")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1);
  let maxSort = Number(sortRows?.[0]?.sort_order ?? 100);

  const rows = missing.map((slug, index) => {
    maxSort += 10;
    const name =
      names?.[slug] ||
      slug
        .split("-")
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ");
    return { slug, name, sort_order: maxSort + index };
  });
  await db.from("categories").insert(rows);
}

export async function attachCategories(
  db: Db,
  videoId: string,
  slugs: string[],
  names?: Record<string, string> | null,
): Promise<void> {
  await ensureCategories(db, slugs, names);
  const { data: cats } = await db.from("categories").select("id,slug").in("slug", slugs);
  if (!cats?.length) return;
  const links = cats.map((c) => ({ video_id: videoId, category_id: c.id }));
  await db.from("video_categories").upsert(links, { onConflict: "video_id,category_id" });
}

export async function insertCandidate(
  db: Db,
  candidate: VideoCandidate,
  categorySlugs: string[] = [],
  categoryNames?: Record<string, string> | null,
): Promise<{ id: string }> {
  const stable = preferStableTubePlayback({
    sourceUrl: candidate.sourceUrl,
    streamUrl: candidate.streamUrl,
    embedUrl: candidate.embedUrl,
  });

  const slug = `${slugify(candidate.title)}-${hashUrl(candidate.sourceUrl)}`;
  const payload = {
    source_name: candidate.sourceName,
    source_url: candidate.sourceUrl,
    title: candidate.title.trim(),
    description: candidate.description?.trim() || null,
    thumbnail_url: candidate.thumbnailUrl || null,
    stream_url: stable.streamUrl,
    embed_url: stable.embedUrl,
    slug,
    status: "pending",
  };

  const { data, error } = await db.from("videos").insert(payload).select("id").single();
  if (error || !data) throw new Error(error?.message || "Insert failed");

  const slugs = [
    ...new Set(
      [...categorySlugs, ...(candidate.categorySlugs ?? [])]
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  if (slugs.length) {
    await attachCategories(db, data.id as string, slugs, categoryNames).catch(() => undefined);
  }
  return { id: data.id as string };
}

export async function listEnabledProviderIds(db: Db): Promise<Set<string>> {
  const { data } = await db.from("scraper_providers").select("id,is_enabled");
  const enabled = new Set<string>();
  for (const row of data ?? []) {
    if (row.is_enabled) enabled.add(String(row.id).toLowerCase());
  }
  // If table empty/unmigrated, default to all known API/HTML providers.
  if (enabled.size === 0) {
    return new Set(["eporner", "redtube", "xnxx", "xvideos"]);
  }
  return enabled;
}

export async function listEnabledSources(db: Db): Promise<
  Array<{
    id: string;
    name: string;
    listing_url: string;
    selectors: Record<string, unknown>;
    max_detail_pages?: number | null;
    is_enabled: boolean;
  }>
> {
  const { data, error } = await db
    .from("scraper_sources")
    .select("id,name,listing_url,selectors,max_detail_pages,is_enabled")
    .eq("is_enabled", true)
    .order("name", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as Array<{
    id: string;
    name: string;
    listing_url: string;
    selectors: Record<string, unknown>;
    max_detail_pages?: number | null;
    is_enabled: boolean;
  }>;
}

export async function enqueueDiscoveredUrls(
  db: Db,
  sourceName: string,
  urls: string[],
): Promise<number> {
  if (!urls.length) return 0;
  let inserted = 0;
  for (let offset = 0; offset < urls.length; offset += 40) {
    const chunk = urls.slice(offset, offset + 40);
    const payload = chunk.map((source_url) => ({
      source_name: sourceName,
      source_url,
      is_processed: false,
    }));
    const { data, error } = await db
      .from("scrape_queue")
      .upsert(payload, { onConflict: "source_name,source_url", ignoreDuplicates: true })
      .select("id");
    if (error) {
      // Fallback: insert missing rows one by one
      for (const source_url of chunk) {
        const { data: existing } = await db
          .from("scrape_queue")
          .select("id")
          .eq("source_name", sourceName)
          .eq("source_url", source_url)
          .limit(1);
        if (existing?.length) continue;
        const { error: insertError } = await db
          .from("scrape_queue")
          .insert({ source_name: sourceName, source_url, is_processed: false });
        if (!insertError) inserted += 1;
      }
    } else {
      inserted += data?.length ?? 0;
    }
  }
  return inserted;
}

export async function fetchUnprocessedBatch(
  db: Db,
  sourceName: string,
  limit = BATCH_LIMIT,
): Promise<Array<{ id: string; source_url: string }>> {
  const { data, error } = await db
    .from("scrape_queue")
    .select("id,source_url")
    .eq("source_name", sourceName)
    .eq("is_processed", false)
    .order("created_at", { ascending: true })
    .limit(Math.max(1, Math.min(limit, BATCH_LIMIT)));
  if (error) throw new Error(error.message);
  return (data ?? []) as Array<{ id: string; source_url: string }>;
}

export async function markQueueProcessed(
  db: Db,
  queueId: string,
  errorMessage?: string | null,
): Promise<void> {
  await db
    .from("scrape_queue")
    .update({
      is_processed: true,
      processed_at: new Date().toISOString(),
      last_error: errorMessage ?? null,
    })
    .eq("id", queueId);
}
