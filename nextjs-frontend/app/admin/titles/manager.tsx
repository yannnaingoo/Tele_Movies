"use client";

import { useEffect, useMemo, useState } from "react";
import { Pin, PinOff, Plus, RefreshCw, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { useConfirmDialog } from "@/components/admin/ConfirmDialog";
import { ListControls, useClientPagination } from "@/components/admin/ListControls";

type TitleRow = {
  id: string;
  title: string;
  is_pinned: boolean;
  used_count: number;
  created_at: string;
};

export default function TitlesManager() {
  const [items, setItems] = useState<TitleRow[]>([]);
  const [title, setTitle] = useState("");
  const [pinNew, setPinNew] = useState(false);
  const [bulk, setBulk] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const { confirm, dialog } = useConfirmDialog();

  const load = async () => {
    const response = await fetch("/api/admin/telegram-titles");
    const data = await response.json();
    if (data.error && !data.data?.length) {
      toast.error(String(data.error));
      setItems([]);
      return;
    }
    setItems(data.data ?? []);
  };

  useEffect(() => {
    void load();
  }, []);

  const pagination = useClientPagination(items, {
    pageSize: 20,
    query,
    filter: (row, q) => row.title.toLowerCase().includes(q),
  });
  const pageItems = useMemo(() => pagination.slice(page), [pagination, page]);

  useEffect(() => {
    if (page > pagination.pageCount) setPage(pagination.pageCount);
  }, [page, pagination.pageCount]);

  async function addTitle(event: React.FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/admin/telegram-titles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title, is_pinned: pinNew }),
    });
    const data = await response.json();
    if (!response.ok || data.error) {
      toast.error(typeof data.error === "string" ? data.error : "Could not add title.");
      return;
    }
    toast.success("Title added.");
    setTitle("");
    setPinNew(false);
    void load();
  }

  async function importBulk(event: React.FormEvent) {
    event.preventDefault();
    setImporting(true);
    try {
      const response = await fetch("/api/admin/telegram-titles", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ import: true, payload: bulk }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Import failed.");
        return;
      }
      toast.success(
        `Imported ${data.imported ?? 0} title(s)` +
          (data.skipped ? ` · skipped ${data.skipped} duplicate(s)` : ""),
      );
      setBulk("");
      void load();
    } finally {
      setImporting(false);
    }
  }

  async function togglePin(row: TitleRow) {
    setBusyId(row.id);
    try {
      const response = await fetch("/api/admin/telegram-titles", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: row.id, is_pinned: !row.is_pinned }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(data.error ? String(data.error) : "Could not update pin.");
        return;
      }
      void load();
    } finally {
      setBusyId(null);
    }
  }

  async function remove(row: TitleRow) {
    const ok = await confirm({
      title: "Delete title?",
      description: `Remove “${row.title}” from the Telegram title pool?`,
      confirmLabel: "Delete title",
    });
    if (!ok) return;

    setBusyId(row.id);
    try {
      const response = await fetch("/api/admin/telegram-titles", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: row.id, delete: true }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(data.error ? String(data.error) : "Delete failed.");
        return;
      }
      toast.success("Title deleted.");
      void load();
    } finally {
      setBusyId(null);
    }
  }

  async function syncFromSource() {
    const ok = await confirm({
      title: "Sync titles from mmallcar.com?",
      description:
        "This launches a headless browser, scrapes listing titles, and inserts new ones into the pool (duplicates are skipped).",
      confirmLabel: "Sync now",
    });
    if (!ok) return;

    setSyncing(true);
    try {
      const response = await fetch("/api/admin/titles/sync", { method: "POST" });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(data.error ? String(data.error) : "Sync failed.");
        return;
      }
      toast.success(
        `Synced from mmallcar.com — ${data.inserted ?? 0} new title(s)` +
          (data.skipped ? ` · ${data.skipped} duplicate(s) skipped` : "") +
          (data.scraped ? ` · ${data.scraped} scraped` : ""),
      );
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Sync failed.");
    } finally {
      setSyncing(false);
    }
  }

  const pinnedCount = items.filter((i) => i.is_pinned).length;
  const unusedCount = items.filter((i) => i.used_count === 0).length;

  return (
    <div className="admin-page">
      {dialog}
      <p className="admin-page-intro">
        Manage Burmese titles for Telegram auto-posts. Pinned titles are used first (then
        unpinned). Otherwise unused titles are preferred before recycled ones.
      </p>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="admin-btn-primary"
          disabled={syncing}
          onClick={() => void syncFromSource()}
        >
          <RefreshCw size={16} className={syncing ? "animate-spin" : undefined} />
          {syncing ? "Syncing from mmallcar.com…" : "Sync Titles from Source"}
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="admin-card">
          <p className="text-xs text-zinc-500">Total titles</p>
          <p className="mt-1 text-2xl font-semibold text-zinc-100">{items.length}</p>
        </div>
        <div className="admin-card">
          <p className="text-xs text-zinc-500">Pinned</p>
          <p className="mt-1 text-2xl font-semibold text-zinc-100">{pinnedCount}</p>
        </div>
        <div className="admin-card">
          <p className="text-xs text-zinc-500">Unused</p>
          <p className="mt-1 text-2xl font-semibold text-zinc-100">{unusedCount}</p>
        </div>
      </div>

      <form onSubmit={addTitle} className="admin-card grid gap-4">
        <h2 className="text-base font-semibold text-zinc-100">Add title</h2>
        <label className="admin-label">
          Burmese title
          <input
            className="admin-input"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="ဥပမာ — မြန်မာလုံး အကြောင်းရာခေါင်းစဉ်"
          />
        </label>
        <label className="admin-check">
          <input type="checkbox" checked={pinNew} onChange={(e) => setPinNew(e.target.checked)} />
          Pin for next Telegram post
        </label>
        <button className="admin-btn-primary w-fit" type="submit">
          <Plus size={16} />
          Add title
        </button>
      </form>

      <form onSubmit={importBulk} className="admin-card grid gap-4">
        <h2 className="text-base font-semibold text-zinc-100">Bulk import</h2>
        <p className="text-sm text-zinc-500">
          Paste one title per line, or a JSON array like{" "}
          <code className="text-zinc-300">[&quot;title 1&quot;, &quot;title 2&quot;]</code> /{" "}
          <code className="text-zinc-300">[{`{ "title": "..." }`}]</code>.
        </p>
        <label className="admin-label">
          Titles payload
          <textarea
            className="admin-textarea min-h-40 font-mono text-xs"
            value={bulk}
            onChange={(e) => setBulk(e.target.value)}
            placeholder={'[\n  "ခေါင်းစဉ် ၁",\n  "ခေါင်းစဉ် ၂"\n]'}
            required
          />
        </label>
        <button className="admin-btn-primary w-fit" type="submit" disabled={importing}>
          <Upload size={16} />
          {importing ? "Importing…" : "Import titles"}
        </button>
      </form>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-zinc-100">Title pool</h2>
        <ListControls
          query={query}
          onQueryChange={(value) => {
            setQuery(value);
            setPage(1);
          }}
          placeholder="Search titles…"
          page={page}
          pageCount={pagination.pageCount}
          total={pagination.total}
          onPageChange={setPage}
        />
        {pagination.total === 0 ? (
          <p className="admin-empty">
            {items.length === 0 ? "No titles yet. Add or import some above." : "No titles match your search."}
          </p>
        ) : (
          pageItems.map((row) => (
            <div key={row.id} className="admin-list-row">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="text-zinc-100">{row.title}</b>
                  {row.is_pinned ? (
                    <span className="admin-badge-success">Pinned</span>
                  ) : row.used_count === 0 ? (
                    <span className="admin-badge-muted">Unused</span>
                  ) : null}
                </div>
                <p className="mt-1 text-sm text-zinc-500">
                  Used {row.used_count}× · Added {new Date(row.created_at).toLocaleString()}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="admin-btn-secondary"
                  disabled={busyId === row.id}
                  onClick={() => void togglePin(row)}
                >
                  {row.is_pinned ? <PinOff size={16} /> : <Pin size={16} />}
                  {row.is_pinned ? "Unpin" : "Pin"}
                </button>
                <button
                  type="button"
                  className="admin-btn-danger"
                  disabled={busyId === row.id}
                  onClick={() => void remove(row)}
                >
                  <Trash2 size={16} />
                  Delete
                </button>
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
