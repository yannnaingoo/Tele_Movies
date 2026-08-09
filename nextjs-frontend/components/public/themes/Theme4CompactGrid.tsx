import Link from "next/link";
import Thumbnail from "@/components/video/Thumbnail";
import type { PublicVideo } from "@/lib/videos/public";
import { formatRelativeTime, formatViews } from "@/lib/videos/format";

/** Theme 4 — Minimalist Compact Grid (high density, no hero). */
export function Theme4CompactGrid({ videos }: { videos: PublicVideo[] }) {
  if (videos.length === 0) {
    return (
      <section className="card" style={{ color: "var(--color-muted)" }}>
        No videos match this filter.
      </section>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
      {videos.map((video) => (
        <Link key={video.id} href={`/watch/${video.id}`} className="group block">
          <div className="relative overflow-hidden rounded-lg bg-black/40 shadow-sm transition duration-300 group-hover:shadow-lg group-hover:shadow-black/40">
            <Thumbnail
              className="aspect-video w-full object-cover transition duration-300 group-hover:scale-[1.06]"
              src={video.thumbnail_url}
              alt={video.title}
            />
            <span
              className="absolute bottom-1.5 right-1.5 rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums"
              style={{
                background: "rgba(0,0,0,0.78)",
                color: "#fff",
              }}
            >
              {formatRelativeTime(video.created_at) || "New"}
            </span>
          </div>
          <div className="mt-1.5 space-y-0.5 px-0.5">
            <h2
              className="line-clamp-2 text-[13px] font-semibold leading-snug"
              style={{ color: "var(--color-text)" }}
            >
              {video.title}
            </h2>
            <p className="text-[11px]" style={{ color: "var(--color-muted)" }}>
              {[formatViews(video.views), formatRelativeTime(video.created_at)]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </Link>
      ))}
    </div>
  );
}
