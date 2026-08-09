import Link from "next/link";
import Thumbnail from "@/components/video/Thumbnail";
import type { PublicVideo } from "@/lib/videos/public";
import { formatRelativeTime, formatViews } from "@/lib/videos/format";

/** Theme 5 — Modern Card Feed (rounded cards, category pill, no hero). */
export function Theme5CardFeed({ videos }: { videos: PublicVideo[] }) {
  if (videos.length === 0) {
    return (
      <section className="card" style={{ color: "var(--color-muted)" }}>
        No videos match this filter.
      </section>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {videos.map((video) => (
        <Link
          key={video.id}
          href={`/watch/${video.id}`}
          className="group overflow-hidden rounded-2xl border transition duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-black/30"
          style={{
            background: "var(--color-card-bg)",
            borderColor: "var(--color-border)",
          }}
        >
          <div className="relative overflow-hidden">
            <Thumbnail
              className="aspect-video w-full object-cover transition duration-300 group-hover:scale-[1.03]"
              src={video.thumbnail_url}
              alt={video.title}
            />
            {video.category_name ? (
              <span
                className="absolute left-2.5 top-2.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                style={{
                  background: "var(--color-primary)",
                  color: "#0a0a0a",
                }}
              >
                {video.category_name}
              </span>
            ) : null}
          </div>
          <div className="space-y-1.5 p-3.5">
            <h2
              className="line-clamp-2 text-sm font-semibold leading-snug"
              style={{ color: "var(--color-text)" }}
            >
              {video.title}
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" style={{ color: "var(--color-muted)" }}>
              {video.category_name ? <span>{video.category_name}</span> : null}
              {video.category_name && typeof video.views === "number" ? <span>·</span> : null}
              {typeof video.views === "number" ? <span>{formatViews(video.views)}</span> : null}
              <span>·</span>
              <span>{formatRelativeTime(video.created_at)}</span>
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}
