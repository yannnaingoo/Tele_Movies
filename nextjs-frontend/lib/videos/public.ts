export const PAGE_SIZE = 24;

export type PublicVideo = {
  id: string;
  title: string;
  thumbnail_url: string | null;
  created_at: string;
  views?: number | null;
  category_name?: string | null;
  category_slug?: string | null;
};

export type Category = {
  id: string;
  slug: string;
  name: string;
  sort_order: number;
  video_count?: number;
};

export type VideoListResult = {
  data: PublicVideo[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  category: string | null;
  q: string | null;
  sort: "latest" | "trending";
};

export function parsePage(value: string | null | undefined): number {
  const n = Number(value ?? "1");
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.floor(n);
}

export function buildVideosHref(params: {
  category?: string | null;
  page?: number | null;
  q?: string | null;
  sort?: string | null;
}): string {
  const search = new URLSearchParams();
  if (params.category) search.set("category", params.category);
  if (params.q) search.set("q", params.q);
  if (params.sort && params.sort !== "latest") search.set("sort", params.sort);
  if (params.page && params.page > 1) search.set("page", String(params.page));
  const qs = search.toString();
  return qs ? `/videos?${qs}` : "/videos";
}
