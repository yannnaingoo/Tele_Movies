"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Thumbnail from "@/components/video/Thumbnail";
import type { PublicVideo } from "@/lib/videos/public";

/** Full-width hero carousel for Netflix layout. */
export function HeroCarousel({ videos }: { videos: PublicVideo[] }) {
  const slides = videos.slice(0, 6);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (slides.length <= 1) return;
    const id = window.setInterval(() => {
      setIndex((i) => (i + 1) % slides.length);
    }, 6500);
    return () => window.clearInterval(id);
  }, [slides.length]);

  if (slides.length === 0) return null;
  const hero = slides[index] ?? slides[0];

  return (
    <section className="relative mb-8 min-h-[56vh] w-full overflow-hidden">
      {slides.map((video, i) => (
        <div
          key={video.id}
          className="absolute inset-0 transition-opacity duration-700"
          style={{ opacity: i === index ? 1 : 0 }}
          aria-hidden={i !== index}
        >
          <Thumbnail className="h-full w-full object-cover" src={video.thumbnail_url} alt={video.title} />
        </div>
      ))}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(90deg, color-mix(in srgb, var(--color-bg) 94%, transparent) 0%, color-mix(in srgb, var(--color-bg) 40%, transparent) 55%, transparent 100%), linear-gradient(0deg, var(--color-bg) 0%, transparent 58%)",
        }}
      />
      <div className="shell relative z-10 flex min-h-[56vh] max-w-[80rem] flex-col justify-end pb-10 pt-24">
        <p
          className="mb-2 text-xs font-semibold uppercase tracking-[0.2em]"
          style={{ color: "var(--color-primary)" }}
        >
          Featured
        </p>
        <h1 className="font-display max-w-2xl text-3xl font-semibold tracking-tight sm:text-5xl">{hero.title}</h1>
        {typeof hero.views === "number" && (
          <p className="mt-2 text-sm font-normal" style={{ color: "var(--color-muted)" }}>
            {hero.views.toLocaleString()} views
          </p>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Link href={`/watch/${hero.id}`} className="theme-btn-primary px-5 py-2.5 text-sm">
            Watch now
          </Link>
          <Link
            href="/videos"
            className="rounded-xl px-5 py-2.5 text-sm font-medium"
            style={{
              background: "color-mix(in srgb, var(--color-text) 12%, transparent)",
              color: "var(--color-text)",
            }}
          >
            Browse all
          </Link>
        </div>
        {slides.length > 1 && (
          <div className="mt-6 flex gap-2">
            {slides.map((slide, i) => (
              <button
                key={slide.id}
                type="button"
                aria-label={`Show featured ${i + 1}`}
                className="h-1.5 rounded-full transition-all"
                style={{
                  width: i === index ? "1.75rem" : "0.55rem",
                  background:
                    i === index
                      ? "var(--color-primary)"
                      : "color-mix(in srgb, var(--color-text) 35%, transparent)",
                }}
                onClick={() => setIndex(i)}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
