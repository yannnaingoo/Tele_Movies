import Link from "next/link";
import type { CSSProperties } from "react";
import type { Category } from "@/lib/videos/public";
import { buildVideosHref } from "@/lib/videos/public";

type Props = {
  categories: Category[];
  activeSlug?: string | null;
  q?: string | null;
  sort?: string | null;
};

function tabClass(active: boolean): string {
  return `rounded-full border px-3 py-1.5 text-sm font-medium transition ${
    active ? "theme-btn-primary border-transparent" : "border-slate-800/80"
  }`;
}

function tabStyle(active: boolean): CSSProperties | undefined {
  if (active) return undefined;
  return {
    background: "var(--color-card-bg)",
    color: "var(--color-muted)",
  };
}

export function CategoryTabs({ categories, activeSlug, q, sort }: Props) {
  return (
    <div id="categories" className="mb-6 flex flex-wrap gap-2">
      <Link href={buildVideosHref({ q, sort, page: 1 })} className={tabClass(!activeSlug)} style={tabStyle(!activeSlug)}>
        All Categories
      </Link>
      {categories.map((cat) => (
        <Link
          key={cat.id}
          href={buildVideosHref({ category: cat.slug, q, sort, page: 1 })}
          className={tabClass(activeSlug === cat.slug)}
          style={tabStyle(activeSlug === cat.slug)}
        >
          {cat.name}
          {typeof cat.video_count === "number" ? (
            <span className="ml-1 opacity-70">({cat.video_count})</span>
          ) : null}
        </Link>
      ))}
    </div>
  );
}
