import Link from "next/link";
import { buildVideosHref } from "@/lib/videos/public";

type Props = {
  page: number;
  totalPages: number;
  category?: string | null;
  q?: string | null;
  sort?: string | null;
};

function pageWindow(current: number, total: number): Array<number | "…"> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set<number>([1, total, current, current - 1, current + 1, current - 2, current + 2]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const result: Array<number | "…"> = [];
  let prev = 0;
  for (const p of sorted) {
    if (prev && p - prev > 1) result.push("…");
    result.push(p);
    prev = p;
  }
  return result;
}

export function Pagination({ page, totalPages, category, q, sort }: Props) {
  if (totalPages <= 1) return null;

  const pages = pageWindow(page, totalPages);
  const prevHref = buildVideosHref({ category, q, sort, page: Math.max(1, page - 1) });
  const nextHref = buildVideosHref({ category, q, sort, page: Math.min(totalPages, page + 1) });

  return (
    <nav className="mt-8 flex flex-wrap items-center justify-center gap-2" aria-label="Pagination">
      <Link
        href={prevHref}
        aria-disabled={page <= 1}
        className={`rounded-xl border px-3 py-1.5 text-sm ${page <= 1 ? "pointer-events-none border-slate-800 text-cinema-meta" : "border-slate-800 text-cinema-title hover:border-slate-700 hover:bg-cinema-surface"}`}
      >
        Previous
      </Link>

      {pages.map((item, index) =>
        item === "…" ? (
          <span key={`ellipsis-${index}`} className="px-2 text-cinema-meta">
            …
          </span>
        ) : (
          <Link
            key={item}
            href={buildVideosHref({ category, q, sort, page: item })}
            className={`min-w-9 rounded-xl px-3 py-1.5 text-center text-sm ${
              item === page
                ? "bg-cinema-accent font-semibold text-cinema-bg"
                : "border border-slate-800 text-cinema-title hover:border-slate-700 hover:bg-cinema-surface"
            }`}
            aria-current={item === page ? "page" : undefined}
          >
            {item}
          </Link>
        ),
      )}

      <Link
        href={nextHref}
        aria-disabled={page >= totalPages}
        className={`rounded-xl border px-3 py-1.5 text-sm ${page >= totalPages ? "pointer-events-none border-slate-800 text-cinema-meta" : "border-slate-800 text-cinema-title hover:border-slate-700 hover:bg-cinema-surface"}`}
      >
        Next
      </Link>
    </nav>
  );
}
