import Link from "next/link";
import Thumbnail from "@/components/video/Thumbnail";
import type { PublicVideo } from "@/lib/videos/public";

/** Single / two-column compact feed (minimal layout). */
export function CompactVideoFeed({ videos }: { videos: PublicVideo[] }) {
  if (videos.length === 0) {
    return (
      <section className="card" style={{ color: "var(--color-muted)" }}>
        No videos in this feed.
      </section>
    );
  }

  return (
    <div className="mx-auto grid max-w-3xl gap-0 sm:max-w-none sm:grid-cols-2 sm:gap-3">
      {videos.map((video) => (
        <Link
          key={video.id}
          href={`/watch/${video.id}`}
          className="theme-list-item group sm:rounded-lg sm:border sm:px-2 sm:!grid-cols-[8rem_1fr]"
          style={{ borderColor: "var(--color-border)" }}
        >
          <Thumbnail
            className="aspect-video w-full rounded object-cover"
            src={video.thumbnail_url}
            alt={video.title}
          />
          <div className="min-w-0 self-center space-y-1 py-1">
            <h2 className="line-clamp-3 text-[15px] font-semibold leading-snug" style={{ color: "var(--color-text)" }}>
              {video.title}
            </h2>
            {typeof video.views === "number" && (
              <p className="text-xs" style={{ color: "var(--color-muted)" }}>
                {video.views.toLocaleString()} views
              </p>
            )}
          </div>
        </Link>
      ))}
    </div>
  );
}
