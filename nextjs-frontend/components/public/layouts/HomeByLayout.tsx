import Link from "next/link";
import type { LayoutStyle } from "@/lib/ui/settings";
import type { PublicVideo } from "@/lib/videos/public";
import type { CategoryVideoRow } from "@/lib/videos/queries";
import { buildVideosHref } from "@/lib/videos/public";
import { CompactVideoFeed } from "@/components/public/layouts/CompactVideoFeed";
import { GridVideoList } from "@/components/public/layouts/GridVideoList";
import { HorizontalCategorySliders } from "@/components/public/layouts/HorizontalCategorySliders";
import { InfiniteVideoFeed } from "@/components/public/layouts/InfiniteVideoFeed";

type HomeProps = {
  layoutStyle: LayoutStyle;
  latest: PublicVideo[];
  trending: PublicVideo[];
  categoryRows: CategoryVideoRow[];
  latestHasMore?: boolean;
};

export function HomeByLayout({
  layoutStyle,
  latest,
  trending,
  categoryRows,
  latestHasMore = false,
}: HomeProps) {
  if (layoutStyle === "netflix_slider") {
    // Featured layout: horizontal rows only — no hero banner.
    return (
      <main className="shell max-w-[80rem] space-y-8 !pt-6 pb-12">
        <HorizontalCategorySliders
          rows={categoryRows}
          extraRows={[
            { title: "Latest", href: "/videos", videos: latest },
            {
              title: "Trending",
              href: buildVideosHref({ sort: "trending" }),
              videos: trending,
            },
          ]}
        />
      </main>
    );
  }

  if (layoutStyle === "compact_grid" || layoutStyle === "card_feed") {
    return (
      <main className="shell max-w-7xl space-y-4 !pt-5 pb-10">
        <div className="flex items-end justify-between gap-3">
          <h1 className="font-display text-2xl font-semibold tracking-tight">Latest</h1>
          <Link href="/videos" className="text-link text-sm">
            Browse all
          </Link>
        </div>
        <InfiniteVideoFeed
          layoutStyle={layoutStyle}
          initialVideos={latest}
          initialPage={1}
          initialHasMore={latestHasMore}
          sort="latest"
        />
      </main>
    );
  }

  if (layoutStyle === "minimal_compact") {
    return (
      <main className="mx-auto max-w-3xl space-y-8 px-4 py-6 sm:max-w-5xl">
        <section>
          <div className="mb-4 flex items-end justify-between gap-3">
            <h1 className="font-display text-xl font-semibold tracking-tight">Latest</h1>
            <Link href="/videos" className="text-link text-sm">
              View all
            </Link>
          </div>
          <CompactVideoFeed videos={latest} />
        </section>
        <section>
          <div className="mb-4 flex items-end justify-between gap-3">
            <h2 className="font-display text-xl font-semibold tracking-tight">Trending</h2>
            <Link href={buildVideosHref({ sort: "trending" })} className="text-link text-sm">
              More
            </Link>
          </div>
          <CompactVideoFeed videos={trending} />
        </section>
      </main>
    );
  }

  return (
    <main className="shell max-w-7xl space-y-8 !pt-5 pb-10">
      <section>
        <div className="mb-4 flex items-end justify-between gap-3">
          <h1 className="font-display text-2xl font-semibold tracking-tight">Latest</h1>
          <Link href="/videos" className="text-link text-sm">
            View all
          </Link>
        </div>
        <GridVideoList videos={latest} />
      </section>
      <section>
        <div className="mb-4 flex items-end justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold tracking-tight">Trending</h2>
          <Link href={buildVideosHref({ sort: "trending" })} className="text-link text-sm">
            More trending
          </Link>
        </div>
        <GridVideoList videos={trending} />
      </section>
    </main>
  );
}
