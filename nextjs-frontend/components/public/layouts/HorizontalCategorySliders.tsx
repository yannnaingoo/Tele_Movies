import Link from "next/link";
import Thumbnail from "@/components/video/Thumbnail";
import type { PublicVideo } from "@/lib/videos/public";
import type { CategoryVideoRow } from "@/lib/videos/queries";
import { buildVideosHref } from "@/lib/videos/public";

function SliderRow({
  title,
  href,
  videos,
}: {
  title: string;
  href: string;
  videos: PublicVideo[];
}) {
  if (videos.length === 0) return null;
  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3 px-1">
        <h2 className="font-display text-xl font-semibold tracking-tight">{title}</h2>
        <Link href={href} className="text-link text-sm">
          See all
        </Link>
      </div>
      <div className="theme-slider">
        {videos.map((video) => (
          <Link key={video.id} href={`/watch/${video.id}`} className="theme-video-card group">
            <Thumbnail
              className="aspect-video w-full object-cover transition-transform duration-200 group-hover:scale-[1.04]"
              src={video.thumbnail_url}
              alt={video.title}
            />
            <div className="space-y-1 p-3">
              <h3 className="line-clamp-2 text-sm font-semibold leading-snug tracking-tight" style={{ color: "var(--color-text)" }}>
                {video.title}
              </h3>
              {typeof video.views === "number" && (
                <p className="text-xs font-normal" style={{ color: "var(--color-muted)" }}>
                  {video.views.toLocaleString()} views
                </p>
              )}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

/** Netflix-style horizontal scrolling rows grouped by category. */
export function HorizontalCategorySliders({
  rows,
  extraRows = [],
}: {
  rows: CategoryVideoRow[];
  extraRows?: Array<{ title: string; href: string; videos: PublicVideo[] }>;
}) {
  const hasContent = rows.length > 0 || extraRows.some((r) => r.videos.length > 0);
  if (!hasContent) {
    return (
      <section className="card" style={{ color: "var(--color-muted)" }}>
        No videos to show yet.
      </section>
    );
  }

  return (
    <div className="space-y-8">
      {extraRows.map((row) => (
        <SliderRow key={row.title} title={row.title} href={row.href} videos={row.videos} />
      ))}
      {rows.map((row) => (
        <SliderRow
          key={row.category.id}
          title={row.category.name}
          href={buildVideosHref({ category: row.category.slug, page: 1 })}
          videos={row.videos}
        />
      ))}
    </div>
  );
}
