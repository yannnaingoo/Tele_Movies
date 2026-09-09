import { createClient } from "@/lib/supabase/server";
import { formatDataStoreError, logDataStoreError } from "@/lib/supabase/errors";
import {
  PAGE_SIZE,
  type Category,
  type PublicVideo,
  type VideoListResult,
  parsePage,
} from "@/lib/videos/public";

type ListOptions = {
  category?: string | null;
  page?: string | number | null;
  q?: string | null;
  sort?: string | null;
  pageSize?: number;
};

type CategoryCountRow = {
  id: string;
  slug: string;
  name: string;
  sort_order: number;
  video_count: number | string | null;
};

async function listCategoriesFallback(): Promise<Category[]> {
  const supabase = await createClient();
  const { data: categories, error } = await supabase
    .from("categories")
    .select("id,slug,name,sort_order")
    .order("sort_order")
    .order("name");

  if (error) {
    throw new Error(formatDataStoreError(error));
  }

  // Avoid loading the full catalog: count via head requests per category when RPC is missing.
  // Prefer applying migration 028 (list_categories_with_counts).
  return (categories ?? []).map((c) => ({ ...c, video_count: undefined }));
}

export async function listCategories(): Promise<Category[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_categories_with_counts");

  if (error) {
    if (/list_categories_with_counts|function/i.test(error.message)) {
      logDataStoreError("videos/listCategories rpc missing", error);
      return listCategoriesFallback();
    }
    throw new Error(formatDataStoreError(error));
  }

  return ((data ?? []) as CategoryCountRow[]).map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    sort_order: row.sort_order,
    video_count: Number(row.video_count ?? 0),
  }));
}

export async function listPublicVideos(options: ListOptions = {}): Promise<VideoListResult> {
  const supabase = await createClient();
  const pageSize = Math.min(Math.max(options.pageSize ?? PAGE_SIZE, 1), 48);
  const page =
    typeof options.page === "number"
      ? Math.max(1, Math.floor(options.page))
      : parsePage(options.page ?? "1");
  const sort = options.sort === "trending" ? "trending" : "latest";
  const q = (options.q ?? "").trim() || null;
  const categorySlug = (options.category ?? "").trim().toLowerCase() || null;

  let categoryId: string | null = null;
  if (categorySlug) {
    const { data: category } = await supabase
      .from("categories")
      .select("id")
      .eq("slug", categorySlug)
      .maybeSingle();

    if (!category) {
      return {
        data: [],
        page: 1,
        pageSize,
        total: 0,
        totalPages: 0,
        category: categorySlug,
        q,
        sort,
      };
    }
    categoryId = category.id as string;
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  // Inner-join filter keeps category paging in SQL (no giant .in(id, ...) lists).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- dynamic select + filters
  let query: any = categoryId
    ? supabase
        .from("videos")
        .select("id,title,thumbnail_url,created_at,views,video_categories!inner(category_id)", {
          count: "exact",
        })
        .eq("status", "published")
        .is("deleted_at", null)
        .eq("is_active", true)
        .eq("video_categories.category_id", categoryId)
    : supabase
        .from("videos")
        .select("id,title,thumbnail_url,created_at,views", { count: "exact" })
        .eq("status", "published")
        .is("deleted_at", null)
        .eq("is_active", true);

  if (q) {
    query = query.ilike("title", `%${q}%`);
  }

  if (sort === "trending") {
    query = query.order("views", { ascending: false }).order("created_at", { ascending: false });
  } else {
    query = query.order("created_at", { ascending: false });
  }

  let { data, count, error } = await query.range(from, to);

  // Fallback when migration 019 (is_active) is not applied yet.
  if (error && /is_active/i.test(error.message)) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let fallback: any = categoryId
      ? supabase
          .from("videos")
          .select("id,title,thumbnail_url,created_at,views,video_categories!inner(category_id)", {
            count: "exact",
          })
          .eq("status", "published")
          .is("deleted_at", null)
          .eq("video_categories.category_id", categoryId)
      : supabase
          .from("videos")
          .select("id,title,thumbnail_url,created_at,views", { count: "exact" })
          .eq("status", "published")
          .is("deleted_at", null);
    if (q) fallback = fallback.ilike("title", `%${q}%`);
    fallback =
      sort === "trending"
        ? fallback.order("views", { ascending: false }).order("created_at", { ascending: false })
        : fallback.order("created_at", { ascending: false });
    const retry = await fallback.range(from, to);
    data = retry.data;
    count = retry.count;
    error = retry.error;
  }

  if (error) {
    throw new Error(formatDataStoreError(error));
  }

  const total = count ?? 0;
  const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
  const rows = ((data ?? []) as PublicVideo[]).map((row) => ({
    id: row.id,
    title: row.title,
    thumbnail_url: row.thumbnail_url,
    created_at: row.created_at,
    views: row.views,
  }));
  const videos = await attachPrimaryCategories(rows);

  return {
    data: videos,
    page,
    pageSize,
    total,
    totalPages,
    category: categorySlug,
    q,
    sort,
  };
}

async function attachPrimaryCategories(videos: PublicVideo[]): Promise<PublicVideo[]> {
  if (videos.length === 0) return videos;
  try {
    const supabase = await createClient();
    const ids = videos.map((v) => v.id);
    const { data: links } = await supabase
      .from("video_categories")
      .select("video_id,category_id")
      .in("video_id", ids);
    if (!links?.length) return videos;

    const categoryIds = [...new Set(links.map((l) => l.category_id as string))];
    const { data: cats } = await supabase
      .from("categories")
      .select("id,name,slug")
      .in("id", categoryIds);
    const byId = new Map((cats ?? []).map((c) => [c.id as string, c]));

    const firstByVideo = new Map<string, { name: string; slug: string }>();
    for (const link of links) {
      if (firstByVideo.has(link.video_id)) continue;
      const cat = byId.get(link.category_id);
      if (!cat) continue;
      firstByVideo.set(link.video_id, { name: cat.name as string, slug: cat.slug as string });
    }

    return videos.map((video) => {
      const cat = firstByVideo.get(video.id);
      return cat
        ? { ...video, category_name: cat.name, category_slug: cat.slug }
        : video;
    });
  } catch (error) {
    logDataStoreError("videos/attachPrimaryCategories", error);
    return videos;
  }
}

export type CategoryVideoRow = {
  category: Category;
  videos: PublicVideo[];
};

/** Latest videos for each category — used by Netflix-style horizontal rows. */
export async function listCategoryVideoRows(options?: {
  pageSize?: number;
  limitCategories?: number;
}): Promise<CategoryVideoRow[]> {
  const pageSize = options?.pageSize ?? 12;
  const limit = options?.limitCategories ?? 8;
  const categories = (await listCategories())
    // When counts are unavailable (pre-028 fallback), keep categories and let per-row queries decide.
    .filter((c) => c.video_count === undefined || (c.video_count ?? 0) > 0)
    .slice(0, limit);

  const rows = await Promise.all(
    categories.map(async (category) => {
      const list = await listPublicVideos({
        category: category.slug,
        page: 1,
        pageSize,
        sort: "latest",
      });
      return { category, videos: list.data };
    }),
  );

  return rows.filter((row) => row.videos.length > 0);
}

type RelatedRpcRow = PublicVideo & { overlap?: number };

function shuffleInPlace<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = items[i];
    items[i] = items[j] as T;
    items[j] = tmp as T;
  }
  return items;
}

/** Popular + recent videos used to fill leftover suggestion slots. */
async function listSuggestionBackfill(
  excludeIds: Set<string>,
  needed: number,
): Promise<PublicVideo[]> {
  if (needed <= 0) return [];
  const poolSize = Math.min(Math.max(needed * 3, 18), 48);
  const [trending, latest] = await Promise.all([
    listPublicVideos({ page: 1, pageSize: poolSize, sort: "trending" }).catch(() => null),
    listPublicVideos({ page: 1, pageSize: poolSize, sort: "latest" }).catch(() => null),
  ]);

  const seen = new Set(excludeIds);
  const pool: PublicVideo[] = [];
  for (const video of [...(trending?.data ?? []), ...(latest?.data ?? [])]) {
    if (seen.has(video.id)) continue;
    seen.add(video.id);
    pool.push(video);
  }
  return shuffleInPlace(pool).slice(0, needed);
}

/**
 * Related / "more like this" videos by shared categories, always filled to `limit`
 * when the catalog has enough published videos.
 * Category overlap first, then a mix of popular and recent titles. The current
 * video is never included.
 */
export async function listRelatedVideos(
  videoId: string,
  limit = 12,
): Promise<PublicVideo[]> {
  const supabase = await createClient();
  const pageSize = Math.min(Math.max(limit, 1), 24);
  let related: PublicVideo[] = [];

  const { data, error } = await supabase.rpc("list_related_videos", {
    p_video_id: videoId,
    p_limit: pageSize,
  });

  if (!error && data) {
    related = (data as RelatedRpcRow[])
      .map(({ overlap: _o, ...video }) => video as PublicVideo)
      .filter((video) => video.id !== videoId);
  } else if (error && !/list_related_videos|function/i.test(error.message)) {
    throw new Error(formatDataStoreError(error));
  } else if (error) {
    logDataStoreError("videos/listRelatedVideos rpc missing", error);
  }

  if (related.length < pageSize) {
    const exclude = new Set<string>([videoId, ...related.map((video) => video.id)]);
    const fill = await listSuggestionBackfill(exclude, pageSize - related.length);
    related = [...related, ...fill];
  }

  return attachPrimaryCategories(related.slice(0, pageSize));
}
