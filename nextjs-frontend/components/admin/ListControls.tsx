"use client";

import { ChevronLeft, ChevronRight, Search } from "lucide-react";

export function ListControls({
  query,
  onQueryChange,
  placeholder = "Search…",
  page,
  pageCount,
  total,
  onPageChange,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  placeholder?: string;
  page: number;
  pageCount: number;
  total: number;
  onPageChange: (page: number) => void;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <label className="relative block min-w-0 flex-1 sm:max-w-sm">
        <Search
          size={16}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
        />
        <input
          className="admin-input pl-9"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={placeholder}
          aria-label="Search"
        />
      </label>
      <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-500">
        <span>
          {total === 0 ? "0 items" : `Page ${page} of ${pageCount} · ${total} item${total === 1 ? "" : "s"}`}
        </span>
        <button
          type="button"
          className="admin-btn-secondary !px-2.5 !py-1.5"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft size={16} />
          Previous
        </button>
        <button
          type="button"
          className="admin-btn-secondary !px-2.5 !py-1.5"
          disabled={page >= pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          Next
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

export function useClientPagination<T>(
  items: T[],
  options: { pageSize?: number; query: string; filter: (item: T, query: string) => boolean },
) {
  const pageSize = options.pageSize ?? 10;
  const normalized = options.query.trim().toLowerCase();
  const filtered =
    normalized.length === 0 ? items : items.filter((item) => options.filter(item, normalized));
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));

  return {
    filtered,
    pageCount,
    total: filtered.length,
    slice(page: number) {
      const safePage = Math.min(Math.max(page, 1), pageCount);
      const start = (safePage - 1) * pageSize;
      return filtered.slice(start, start + pageSize);
    },
  };
}
