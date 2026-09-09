import Link from "next/link";
import { InfiniteVideoFeed } from "@/components/public/layouts/InfiniteVideoFeed";
import { HorizontalCategorySliders } from "@/components/public/layouts/HorizontalCategorySliders";
import type { LayoutStyle } from "@/lib/ui/settings";
import type { Category, PublicVideo } from "@/lib/videos/public";
import type { CategoryVideoRow } from "@/lib/videos/queries";
import { buildVideosHref } from "@/lib/videos/public";

type Props = {
  layoutStyle: LayoutStyle;
  title: string;
  total: number;
  page: number;
  totalPages: number;
  videos: PublicVideo[];
  category: string | null;
  q: string | null;
  sort: string;
  categories: Category[];
  categoryRows: CategoryVideoRow[];
};

export function BrowseByLayout({
  layoutStyle,
  title,
  total,
  page,
  totalPages,
  videos,
  category,
  q,
  sort,
  categoryRows,
}: Props) {
  const showFeaturedSliders =
    layoutStyle === "netflix_slider" && !category && !q && page <= 1;

  const sortControls = (
    <div className="flex gap-2 text-sm">
      <Link
        href={buildVideosHref({ category, q, sort: "latest", page: 1 })}
        className={`rounded-xl px-3 py-1.5 font-medium ${sort === "latest" ? "theme-btn-primary" : "border border-slate-800"}`}
        style={
          sort === "latest"
            ? undefined
            : { background: "var(--color-card-bg)", color: "var(--color-muted)" }
        }
      >
        Latest
      </Link>
      <Link
        href={buildVideosHref({ category, q, sort: "trending", page: 1 })}
        className={`rounded-xl px-3 py-1.5 font-medium ${sort === "trending" ? "theme-btn-primary" : "border border-slate-800"}`}
        style={
          sort === "trending"
            ? undefined
            : { background: "var(--color-card-bg)", color: "var(--color-muted)" }
        }
      >
        Trending
      </Link>
    </div>
  );

  return (
    <main
      className={`space-y-5 pb-10 ${
        layoutStyle === "minimal_compact"
          ? "mx-auto max-w-3xl px-4 py-6 sm:max-w-5xl"
          : "shell max-w-7xl !pt-5"
      }`}
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm font-normal" style={{ color: "var(--color-muted)" }}>
            {total.toLocaleString()} video{total === 1 ? "" : "s"}
          </p>
        </div>
        {sortControls}
      </div>

      {showFeaturedSliders ? (
        <HorizontalCategorySliders
          rows={categoryRows}
          extraRows={[
            {
              title: sort === "trending" ? "Trending Now" : "Latest drops",
              href: buildVideosHref({ sort }),
              videos,
            },
          ]}
        />
      ) : (
        <InfiniteVideoFeed
          layoutStyle={layoutStyle === "netflix_slider" ? "modern_grid" : layoutStyle}
          initialVideos={videos}
          initialPage={page}
          initialHasMore={page < totalPages}
          category={category}
          q={q}
          sort={sort}
        />
      )}
    </main>
  );
}
