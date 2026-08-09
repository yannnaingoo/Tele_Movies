"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LayoutStyle } from "@/lib/ui/settings";
import type { PublicVideo, VideoListResult } from "@/lib/videos/public";
import { GridVideoList } from "@/components/public/layouts/GridVideoList";
import { CompactVideoFeed } from "@/components/public/layouts/CompactVideoFeed";
import { Theme4CompactGrid } from "@/components/public/themes/Theme4CompactGrid";
import { Theme5CardFeed } from "@/components/public/themes/Theme5CardFeed";

type Props = {
  layoutStyle: LayoutStyle;
  initialVideos: PublicVideo[];
  initialPage: number;
  initialHasMore: boolean;
  category?: string | null;
  q?: string | null;
  sort?: string | null;
  pageSize?: number;
};

function VideoBatch({ layoutStyle, videos }: { layoutStyle: LayoutStyle; videos: PublicVideo[] }) {
  if (layoutStyle === "compact_grid") return <Theme4CompactGrid videos={videos} />;
  if (layoutStyle === "card_feed") return <Theme5CardFeed videos={videos} />;
  if (layoutStyle === "minimal_compact") return <CompactVideoFeed videos={videos} />;
  return <GridVideoList videos={videos} />;
}

/** Infinite feed that appends `/api/videos` pages as the user scrolls. */
export function InfiniteVideoFeed({
  layoutStyle,
  initialVideos,
  initialPage,
  initialHasMore,
  category,
  q,
  sort,
  pageSize = 24,
}: Props) {
  const [videos, setVideos] = useState(initialVideos);
  const [page, setPage] = useState(initialPage);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadingRef = useRef(false);

  // Reset when filters change (SSR remount / navigation).
  useEffect(() => {
    setVideos(initialVideos);
    setPage(initialPage);
    setHasMore(initialHasMore);
    setError(null);
  }, [initialVideos, initialPage, initialHasMore, category, q, sort, layoutStyle]);

  const loadMore = useCallback(async () => {
    if (loadingRef.current || !hasMore) return;
    loadingRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const nextPage = page + 1;
      const params = new URLSearchParams({
        page: String(nextPage),
        limit: String(pageSize),
      });
      if (category) params.set("category", category);
      if (q) params.set("q", q);
      if (sort && sort !== "latest") params.set("sort", sort);

      const response = await fetch(`/api/videos?${params.toString()}`, { cache: "no-store" });
      const data = (await response.json()) as VideoListResult & {
        hasMore?: boolean;
        error?: string;
      };
      if (!response.ok || data.error) {
        throw new Error(data.error || "Failed to load more videos.");
      }
      setVideos((prev) => {
        const seen = new Set(prev.map((v) => v.id));
        const appended = (data.data ?? []).filter((v) => !seen.has(v.id));
        return [...prev, ...appended];
      });
      setPage(data.page ?? nextPage);
      setHasMore(
        typeof data.hasMore === "boolean"
          ? data.hasMore
          : (data.page ?? nextPage) < (data.totalPages ?? 0),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load more videos.");
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [category, hasMore, page, pageSize, q, sort]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadMore();
        }
      },
      { rootMargin: "320px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loadMore, videos.length]);

  return (
    <div className="space-y-6">
      <VideoBatch layoutStyle={layoutStyle} videos={videos} />

      <div ref={sentinelRef} className="flex flex-col items-center justify-center gap-2 py-6">
        {loading && (
          <div className="flex items-center gap-2 text-sm" style={{ color: "var(--color-muted)" }}>
            <span
              className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-current border-r-transparent"
              aria-hidden
            />
            Loading more…
          </div>
        )}
        {error && (
          <button
            type="button"
            className="text-sm underline"
            style={{ color: "var(--color-primary)" }}
            onClick={() => void loadMore()}
          >
            {error} — Retry
          </button>
        )}
        {!hasMore && videos.length > 0 && !loading && (
          <p className="text-xs" style={{ color: "var(--color-muted)" }}>
            You’re all caught up.
          </p>
        )}
      </div>
    </div>
  );
}
