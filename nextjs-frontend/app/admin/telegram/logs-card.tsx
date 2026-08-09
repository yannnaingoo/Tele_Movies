"use client";

import { useEffect, useState } from "react";
import { ChevronDown, RefreshCw } from "lucide-react";

type TelegramLogRow = {
  id: string;
  video_id: string | null;
  video_title: string | null;
  channel_name: string | null;
  channel_id: string | null;
  status: "SUCCESS" | "FAILED" | string;
  error_message: string | null;
  message_id: number | null;
  source: string;
  posted_at: string;
};

type Stats = {
  success30: number;
  failed30: number;
  total30: number;
  successRate30: number | null;
  successAll: number;
  failedAll: number;
  totalAll: number;
  successRateAll: number | null;
};

function formatWhen(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export default function TelegramLogsCard() {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<TelegramLogRow[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [total, setTotal] = useState(0);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "SUCCESS" | "FAILED">("ALL");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);

  const load = async (nextPage = page, nextStatus = statusFilter, nextQuery = query) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        pageSize: "20",
      });
      if (nextStatus !== "ALL") params.set("status", nextStatus);
      if (nextQuery.trim()) params.set("q", nextQuery.trim());

      const response = await fetch(`/api/admin/telegram/logs?${params}`);
      const data = await response.json();
      if (!response.ok || data.error) {
        setError(typeof data.error === "string" ? data.error : "Failed to load Telegram logs.");
        setRows([]);
        setStats(null);
        return;
      }
      setRows(data.data ?? []);
      setStats(data.stats ?? null);
      setPage(data.page ?? nextPage);
      setPageCount(data.pageCount ?? 1);
      setTotal(data.total ?? 0);
      setHasLoaded(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const handle = window.setTimeout(() => {
      void load(1, statusFilter, query);
    }, query ? 300 : 0);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, statusFilter, query]);

  return (
    <section className="admin-card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-start justify-between gap-3 text-left"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-zinc-100">Post analytics &amp; logs</h2>
            <p className="mt-1 text-xs text-zinc-500">
              Per-channel broadcast status (SUCCESS / FAILED), errors, and success rate.
              {!open && hasLoaded && total > 0 ? ` · ${total} log row(s)` : ""}
            </p>
          </div>
          <ChevronDown
            size={18}
            className={`mt-0.5 shrink-0 text-zinc-500 transition ${open ? "rotate-180" : ""}`}
          />
        </button>
        {open && (
          <button
            type="button"
            className="admin-btn-secondary"
            disabled={loading}
            onClick={() => void load(page, statusFilter, query)}
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : undefined} />
            Refresh
          </button>
        )}
      </div>

      {open && (
        <>
          {stats && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 px-3 py-3">
                <p className="text-[11px] uppercase tracking-wide text-zinc-500">Success rate (30d)</p>
                <p className="mt-1 text-2xl font-semibold text-emerald-300">
                  {stats.successRate30 == null ? "—" : `${stats.successRate30}%`}
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  {stats.success30} ok · {stats.failed30} failed
                </p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 px-3 py-3">
                <p className="text-[11px] uppercase tracking-wide text-zinc-500">
                  All-time success rate
                </p>
                <p className="mt-1 text-2xl font-semibold text-zinc-100">
                  {stats.successRateAll == null ? "—" : `${stats.successRateAll}%`}
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  {stats.successAll} ok · {stats.failedAll} failed
                </p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 px-3 py-3">
                <p className="text-[11px] uppercase tracking-wide text-zinc-500">Failed (30d)</p>
                <p className="mt-1 text-2xl font-semibold text-rose-300">{stats.failed30}</p>
                <p className="mt-1 text-xs text-zinc-500">Translation / posting errors</p>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 px-3 py-3">
                <p className="text-[11px] uppercase tracking-wide text-zinc-500">Log rows</p>
                <p className="mt-1 text-2xl font-semibold text-zinc-100">{total}</p>
                <p className="mt-1 text-xs text-zinc-500">Matching current filter</p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {(["ALL", "SUCCESS", "FAILED"] as const).map((value) => (
              <button
                key={value}
                type="button"
                className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                  statusFilter === value
                    ? "bg-rose-600 text-white"
                    : "border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600"
                }`}
                onClick={() => {
                  setStatusFilter(value);
                  setPage(1);
                }}
              >
                {value === "ALL" ? "All" : value}
              </button>
            ))}
            <input
              className="admin-input ml-auto max-w-xs"
              placeholder="Search title, channel, error…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
          </div>

          {error && <p className="admin-status text-rose-300">{error}</p>}

          {rows.length === 0 && !error ? (
            <p className="text-sm text-zinc-500">
              {loading
                ? "Loading logs…"
                : "No Telegram post logs yet. Run a daily or manual post to populate."}
            </p>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Post date</th>
                    <th>Status</th>
                    <th>Channel</th>
                    <th>Video</th>
                    <th>Source</th>
                    <th>Error</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td className="whitespace-nowrap text-zinc-400">
                        {formatWhen(row.posted_at)}
                      </td>
                      <td>
                        <span
                          className={`rounded px-2 py-0.5 text-xs font-semibold ${
                            row.status === "SUCCESS"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-rose-500/15 text-rose-300"
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="text-zinc-200">
                        <div className="max-w-[10rem] truncate">{row.channel_name || "—"}</div>
                        <div className="max-w-[10rem] truncate font-mono text-[11px] text-zinc-500">
                          {row.channel_id || ""}
                        </div>
                      </td>
                      <td className="text-zinc-200">
                        <div className="max-w-[16rem] truncate">
                          {row.video_title || row.video_id || "—"}
                        </div>
                      </td>
                      <td className="text-xs uppercase text-zinc-500">{row.source}</td>
                      <td className="text-xs text-rose-300/90">
                        <div
                          className="max-w-[18rem] truncate"
                          title={row.error_message || undefined}
                        >
                          {row.error_message || "—"}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {pageCount > 1 && (
            <div className="flex items-center justify-between gap-3 text-sm text-zinc-400">
              <span>
                Page {page} of {pageCount}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="admin-btn-secondary !px-3 !py-1.5"
                  disabled={loading || page <= 1}
                  onClick={() => void load(page - 1, statusFilter, query)}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="admin-btn-secondary !px-3 !py-1.5"
                  disabled={loading || page >= pageCount}
                  onClick={() => void load(page + 1, statusFilter, query)}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
