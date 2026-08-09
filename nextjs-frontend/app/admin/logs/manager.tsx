"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { ListControls } from "@/components/admin/ListControls";

type LogRow = {
  id: string;
  admin_id: string | null;
  action: string;
  details: string | null;
  created_at: string;
  admin_username: string | null;
  admin_email: string | null;
};

export default function LogsManager() {
  const [rows, setRows] = useState<LogRow[]>([]);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);

  const load = async (nextPage = page, nextQuery = query) => {
    setLoading(true);
    setStatus("");
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        pageSize: "20",
      });
      if (nextQuery.trim()) params.set("q", nextQuery.trim());
      const response = await fetch(`/api/admin/logs?${params}`);
      const data = await response.json();
      if (!response.ok || data.error) {
        setStatus(data.error ? String(data.error) : "Failed to load logs.");
        setRows([]);
        return;
      }
      setRows(data.data ?? []);
      setPage(data.page ?? nextPage);
      setPageCount(data.pageCount ?? 1);
      setTotal(data.total ?? 0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const handle = window.setTimeout(() => {
      void load(1, query);
    }, query ? 300 : 0);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  return (
    <div className="admin-page">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="admin-page-intro">
          Audit trail of admin logins and create / update / delete actions across the console.
        </p>
        <button type="button" className="admin-btn-secondary" onClick={() => void load(page, query)} disabled={loading}>
          <RefreshCw size={16} className={loading ? "animate-spin" : undefined} />
          Refresh
        </button>
      </div>

      {status && <p className="admin-status">{status}</p>}

      <ListControls
        query={query}
        onQueryChange={(value) => {
          setQuery(value);
          setPage(1);
        }}
        placeholder="Search action or details…"
        page={page}
        pageCount={pageCount}
        total={total}
        onPageChange={(next) => {
          setPage(next);
          void load(next, query);
        }}
      />

      {rows.length === 0 ? (
        <p className="admin-empty">{loading ? "Loading…" : "No activity logged yet."}</p>
      ) : (
        <div className="admin-table-wrap overflow-x-auto">
          <table className="admin-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Admin</th>
                <th>Action</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="whitespace-nowrap text-zinc-400">
                    {new Date(row.created_at).toLocaleString()}
                  </td>
                  <td>
                    <div className="font-medium text-zinc-100">{row.admin_username ?? "—"}</div>
                    {row.admin_email && <div className="text-xs text-zinc-500">{row.admin_email}</div>}
                  </td>
                  <td>
                    <span className="admin-badge-muted font-mono">{row.action}</span>
                  </td>
                  <td className="max-w-md truncate font-mono text-xs text-zinc-500" title={row.details ?? ""}>
                    {row.details || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
