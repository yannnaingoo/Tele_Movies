"use client";

import { useEffect, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useConfirmDialog } from "@/components/admin/ConfirmDialog";
import Thumbnail from "@/components/video/Thumbnail";

type TrashedVideo = {
  id: string;
  title: string;
  thumbnail_url?: string | null;
  source_url: string;
  deleted_at: string;
  created_at: string;
};

export default function TrashManager() {
  const [videos, setVideos] = useState<TrashedVideo[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const { confirm, dialog } = useConfirmDialog();

  const PAGE_SIZE = 50;
  const allSelected = videos.length > 0 && videos.every((video) => selected.has(video.id));
  const selectedCount = selected.size;

  const load = async (nextPage = page) => {
    const params = new URLSearchParams({
      page: String(nextPage),
      pageSize: String(PAGE_SIZE),
    });
    const response = await fetch(`/api/admin/videos/trash?${params}`);
    const data = await response.json();
    if (data.error) {
      toast.error(String(data.error));
      setVideos([]);
      setSelected(new Set());
      return;
    }
    const rows: TrashedVideo[] = data.data ?? [];
    setVideos(rows);
    setTotal(Number(data.total ?? 0));
    setTotalPages(Math.max(1, Number(data.totalPages ?? 1)));
    setPage(Number(data.page ?? nextPage));
    setSelected((prev) => {
      const next = new Set<string>();
      for (const id of prev) {
        if (rows.some((row) => row.id === id)) next.add(id);
      }
      return next;
    });
  };

  useEffect(() => {
    void load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (allSelected) {
      setSelected(new Set());
      return;
    }
    setSelected(new Set(videos.map((video) => video.id)));
  }

  async function restore(video: TrashedVideo) {
    setBusyId(video.id);
    try {
      const response = await fetch(`/api/admin/videos/${video.id}/restore`, { method: "PATCH" });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(data.error ? String(data.error) : "Restore failed.");
        return;
      }
      toast.success(`Restored “${video.title}”.`);
      void load();
    } finally {
      setBusyId(null);
    }
  }

  async function permanentlyDelete(video: TrashedVideo) {
    const ok = await confirm({
      title: "Permanently delete?",
      description: `This permanently removes “${video.title}” and any local upload files. This cannot be undone.`,
      confirmLabel: "Delete forever",
    });
    if (!ok) return;

    setBusyId(video.id);
    try {
      const response = await fetch(`/api/admin/videos/${video.id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(data.error ? String(data.error) : "Permanent delete failed.");
        return;
      }
      toast.success(`Permanently deleted “${video.title}”.`);
      void load();
    } finally {
      setBusyId(null);
    }
  }

  async function restoreSelected() {
    if (selectedCount === 0) return;
    const ok = await confirm({
      title: "Restore selected?",
      description: `Restore ${selectedCount} video${selectedCount === 1 ? "" : "s"} back to the public site?`,
      confirmLabel: "Restore selected",
      danger: false,
    });
    if (!ok) return;

    setBusy(true);
    try {
      const response = await fetch("/api/admin/videos/trash", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: [...selected], action: "restore" }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(data.error ? String(data.error) : "Bulk restore failed.");
        return;
      }
      toast.success(`Restored ${data.restored ?? selectedCount} video(s).`);
      setSelected(new Set());
      void load();
    } finally {
      setBusy(false);
    }
  }

  async function deleteSelectedForever() {
    if (selectedCount === 0) return;
    const ok = await confirm({
      title: "Delete selected forever?",
      description: `Permanently delete ${selectedCount} selected video${selectedCount === 1 ? "" : "s"} and any local upload files. This cannot be undone.`,
      confirmLabel: "Delete selected forever",
    });
    if (!ok) return;

    setBusy(true);
    try {
      const response = await fetch("/api/admin/videos/trash", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: [...selected] }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(data.error ? String(data.error) : "Bulk delete failed.");
        return;
      }
      toast.success(`Permanently deleted ${data.deleted ?? selectedCount} video(s).`);
      setSelected(new Set());
      void load();
    } finally {
      setBusy(false);
    }
  }

  async function emptyTrash() {
    if (total === 0) return;
    const ok = await confirm({
      title: "Empty Trash?",
      description: `Permanently delete all ${total} item${total === 1 ? "" : "s"} in Trash. This cannot be undone.`,
      confirmLabel: "Empty Trash",
    });
    if (!ok) return;

    setBusy(true);
    try {
      const response = await fetch("/api/admin/videos/trash?all=true", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(data.error ? String(data.error) : "Empty trash failed.");
        return;
      }
      toast.success(`Emptied trash (${data.deleted ?? 0} deleted).`);
      setSelected(new Set());
      void load(1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-page">
      {dialog}
      <p className="admin-page-intro">
        Soft-deleted videos are hidden from the public site. Restore them or permanently delete rows
        (and any local upload files).
      </p>

      {totalPages > 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-zinc-500">
          <span>
            Page {page} of {totalPages} · {total} in trash
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              className="admin-btn-secondary !px-2.5 !py-1.5"
              disabled={page <= 1 || busy}
              onClick={() => void load(page - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              className="admin-btn-secondary !px-2.5 !py-1.5"
              disabled={page >= totalPages || busy}
              onClick={() => void load(page + 1)}
            >
              Next
            </button>
          </div>
        </div>
      ) : null}

      {videos.length > 0 && (
        <div className="admin-card flex flex-wrap items-center justify-between gap-3 !py-3">
          <label className="admin-check">
            <input type="checkbox" checked={allSelected} onChange={toggleSelectAll} disabled={busy} />
            Select all on this page ({videos.length}
            {total > videos.length ? ` of ${total}` : ""})
          </label>
          <button
            type="button"
            className="admin-btn-danger"
            disabled={busy || videos.length === 0}
            onClick={() => void emptyTrash()}
          >
            <Trash2 size={16} />
            Empty Trash
          </button>
        </div>
      )}

      {selectedCount > 0 && (
        <div className="admin-card flex flex-wrap items-center justify-between gap-3 border-rose-900/40 bg-rose-950/20 !py-3">
          <p className="text-sm text-zinc-300">
            <b className="text-zinc-100">{selectedCount}</b> item
            {selectedCount === 1 ? "" : "s"} selected
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="admin-btn-success"
              disabled={busy}
              onClick={() => void restoreSelected()}
            >
              <RotateCcw size={16} />
              Restore Selected
            </button>
            <button
              type="button"
              className="admin-btn-danger"
              disabled={busy}
              onClick={() => void deleteSelectedForever()}
            >
              <Trash2 size={16} />
              Delete Selected Forever
            </button>
          </div>
        </div>
      )}

      <section className="space-y-2">
        {videos.length === 0 ? (
          <p className="admin-empty">Trash is empty.</p>
        ) : (
          videos.map((video) => {
            const isSelected = selected.has(video.id);
            return (
              <article
                key={video.id}
                className={`admin-list-row ${isSelected ? "border-rose-800/60 bg-rose-950/10" : ""}`}
              >
                <label className="flex items-start pt-1">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-rose-600"
                    checked={isSelected}
                    disabled={busy || busyId === video.id}
                    onChange={() => toggleOne(video.id)}
                    aria-label={`Select ${video.title}`}
                  />
                </label>
                <Thumbnail
                  className="h-16 w-28 shrink-0 rounded-lg object-cover"
                  src={video.thumbnail_url}
                  alt={video.title}
                />
                <div className="min-w-0 flex-1">
                  <h2 className="font-medium text-zinc-100">{video.title}</h2>
                  <p className="text-sm text-zinc-500">
                    Trashed {video.deleted_at ? new Date(video.deleted_at).toLocaleString() : "—"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="admin-btn-success"
                    disabled={busy || busyId === video.id}
                    onClick={() => void restore(video)}
                  >
                    <RotateCcw size={16} />
                    Restore
                  </button>
                  <button
                    type="button"
                    className="admin-btn-danger"
                    disabled={busy || busyId === video.id}
                    onClick={() => void permanentlyDelete(video)}
                  >
                    <Trash2 size={16} />
                    Delete forever
                  </button>
                </div>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
