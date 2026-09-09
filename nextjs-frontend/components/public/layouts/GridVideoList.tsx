import Link from "next/link";
import Thumbnail from "@/components/video/Thumbnail";
import type { PublicVideo } from "@/lib/videos/public";

type Props = {
  videos: PublicVideo[];
  /** Override the default 2–6 column catalog grid (e.g. watch-page suggestions). */
  className?: string;
};

/** Dense responsive grid (4–6 columns on large screens). */
export function GridVideoList({ videos, className }: Props) {
  if (videos.length === 0) {
    return (
      <section className="card" style={{ color: "var(--color-muted)" }}>
        No videos match this filter.
      </section>
    );
  }

  return (
    <div
      className={
        className ??
        "grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6"
      }
    >
      {videos.map((video) => (
        <Link key={video.id} href={`/watch/${video.id}`} className="theme-video-card group">
          <div className="relative overflow-hidden">
          <Thumbnail
            className="aspect-video w-full object-cover transition-transform duration-200 group-hover:scale-[1.04]"
            src={video.thumbnail_url}
            alt={video.title}
          />
          </div>
          <div className="space-y-1 p-2.5">
            <h2 className="line-clamp-2 text-sm font-semibold leading-snug tracking-tight" style={{ color: "var(--color-text)" }}>
              {video.title}
            </h2>
            {typeof video.views === "number" && (
              <p className="text-xs font-normal" style={{ color: "var(--color-muted)" }}>
                {video.views.toLocaleString()} views
              </p>
            )}
          </div>
        </Link>
      ))}
    </div>
  );
}
