"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Pencil, Save, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useConfirmDialog } from "@/components/admin/ConfirmDialog";
import { ListControls } from "@/components/admin/ListControls";

type Category = { id: string; slug: string; name: string; sort_order: number };

type Video = {
  id: string;
  title: string;
  description?: string | null;
  source_url: string;
  stream_url?: string | null;
  embed_url?: string | null;
  thumbnail_url?: string | null;
  created_at: string;
  category_ids?: string[];
};

type Form = Partial<Video> & { category_ids?: string[] };

const PAGE_SIZE = 10;

const empty: Form = {
  title: "",
  description: "",
  source_url: "",
  stream_url: "",
  embed_url: "",
  thumbnail_url: "",
  category_ids: [],
};

export default function VideosManager() {
  const [videos, setVideos] = useState<Video[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [form, setForm] = useState<Form>(empty);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [queueWaiting, setQueueWaiting] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { confirm, dialog } = useConfirmDialog();

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  const load = async (options?: { page?: number; q?: string }) => {
    const nextPage = options?.page ?? page;
    const nextQ = options?.q ?? debouncedQuery;
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
      });
      if (nextQ) params.set("q", nextQ);
      const response = await fetch(`/api/admin/videos?${params}`);
      const data = await response.json();
      if (!response.ok || (data.error && !data.data)) {
        const message = String(data.error || `Request failed (${response.status})`);
        setLoadError(message);
        toast.error(message);
        setVideos([]);
        return;
      }
      setLoadError(null);
      setVideos(data.data ?? []);
      setCategories(data.categories ?? []);
      setTotal(Number(data.total ?? 0));
      setTotalPages(Math.max(1, Number(data.totalPages ?? 1)));
      if (typeof data.page === "number") setPage(data.page);
    } catch (error) {
      const message =
        error instanceof Error
          ? `Backend API disconnected or Database offline (${error.message})`
          : "Backend API disconnected or Database offline";
      setLoadError(message);
      toast.error(message);
      setVideos([]);
    }
  };

  useEffect(() => {
    void load({ page, q: debouncedQuery });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload on server page/search only
  }, [page, debouncedQuery]);

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/api/admin/telegram/post-now");
        const data = await response.json();
        if (response.ok) setQueueWaiting(data.queue?.waitingCount ?? null);
      } catch {
        // ignore
      }
    })();
  }, []);

  const set = (field: keyof Form, value: string) =>
    setForm((previous) => ({ ...previous, [field]: value }));

  const toggleCategory = (id: string) => {
    setForm((previous) => {
      const current = previous.category_ids ?? [];
      return {
        ...previous,
        category_ids: current.includes(id) ? current.filter((c) => c !== id) : [...current, id],
      };
    });
  };

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/admin/videos", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...form, category_ids: form.category_ids ?? [] }),
    });
    const data = await response.json();
    if (!response.ok || data.error) {
      toast.error(typeof data.error === "string" ? data.error : "Could not save video.");
      return;
    }
    toast.success(form.id ? "Video updated." : "Video published.");
    setForm(empty);
    void load({ page, q: debouncedQuery });
  }

  async function moveToTrash(video: Video) {
    const ok = await confirm({
      title: "Move to Trash?",
      description: `“${video.title}” will disappear from the public site until restored.`,
      confirmLabel: "Move to Trash",
    });
    if (!ok) return;

    setBusyId(video.id);
    try {
      const response = await fetch(`/api/admin/videos/${video.id}/trash`, { method: "PATCH" });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(data.error ? String(data.error) : "Failed to move to trash.");
        return;
      }
      toast.success(`Moved “${video.title}” to Trash.`);
      if (form.id === video.id) setForm(empty);
      void load({ page, q: debouncedQuery });
    } finally {
      setBusyId(null);
    }
  }

  async function postToTelegram(video: Video) {
    const ok = await confirm({
      title: "Post to Telegram Now?",
      description: `Broadcast “${video.title}” to all active Telegram channels immediately.`,
      confirmLabel: "Post now",
      danger: false,
    });
    if (!ok) return;

    setBusyId(video.id);
    try {
      const response = await fetch("/api/telegram/post-now", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ videoId: video.id }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Telegram post failed.");
        return;
      }
      if ((data.posted ?? 0) > 0) {
        toast.success("Posted to Telegram.");
        if (typeof data.queue?.waitingCount === "number") {
          setQueueWaiting(data.queue.waitingCount);
        }
      } else {
        toast.message(data.videos?.[0]?.error || "Nothing posted.");
      }
    } catch {
      toast.error("Telegram post request failed.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="admin-page">
      {dialog}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="admin-page-intro">
          Publish licensed videos, assign categories for public filters, and move items to Trash when
          needed. Telegram posting lives under Admin → Telegram.
        </p>
        <Link href="/admin/telegram" className="admin-btn-secondary">
          <Send size={16} />
          Telegram
          {queueWaiting != null ? ` (${queueWaiting} waiting)` : ""}
        </Link>
      </div>

      {loadError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-sm text-rose-100">
          <p className="font-semibold text-rose-200">Backend API disconnected or Database offline</p>
          <p className="mt-1 text-rose-100/90">{loadError}</p>
          <button type="button" className="admin-btn-secondary mt-3" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}

      <form onSubmit={save} className="admin-card grid gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-zinc-100">
            {form.id ? "Edit video" : "Publish video"}
          </h2>
          <button type="submit" className="admin-btn-primary">
            <Save size={16} />
            {form.id ? "Update" : "Publish"}
          </button>
        </div>

        <label className="admin-label">
          <span>Title</span>
          <input
            className="admin-input"
            value={form.title ?? ""}
            onChange={(e) => set("title", e.target.value)}
            placeholder="Video title"
            required
          />
        </label>
        <label className="admin-label">
          <span>Description</span>
          <textarea
            className="admin-textarea"
            value={form.description ?? ""}
            onChange={(e) => set("description", e.target.value)}
            placeholder="Optional description"
          />
        </label>
        <label className="admin-label">
          <span>Authorized source URL</span>
          <input
            className="admin-input"
            value={form.source_url ?? ""}
            onChange={(e) => set("source_url", e.target.value)}
            placeholder="https://"
            required
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="admin-label">
            <span>Stream URL</span>
            <input
              className="admin-input"
              value={form.stream_url ?? ""}
              onChange={(e) => set("stream_url", e.target.value)}
              placeholder="MP4 or HLS"
            />
          </label>
          <label className="admin-label">
            <span>Embed URL</span>
            <input
              className="admin-input"
              value={form.embed_url ?? ""}
              onChange={(e) => set("embed_url", e.target.value)}
              placeholder="If no stream URL"
            />
          </label>
        </div>
        <label className="admin-label">
          <span>Thumbnail URL</span>
          <input
            className="admin-input"
            value={form.thumbnail_url ?? ""}
            onChange={(e) => set("thumbnail_url", e.target.value)}
            placeholder="https://"
          />
        </label>
        <fieldset className="admin-labelset">
          <legend>Categories</legend>
          <div className="flex flex-wrap gap-3">
            {categories.map((cat) => (
              <label key={cat.id} className="admin-check">
                <input
                  type="checkbox"
                  checked={(form.category_ids ?? []).includes(cat.id)}
                  onChange={() => toggleCategory(cat.id)}
                />
                {cat.name}
              </label>
            ))}
          </div>
        </fieldset>
      </form>

      <ListControls
        query={query}
        onQueryChange={(value) => {
          setQuery(value);
          setPage(1);
        }}
        page={page}
        pageCount={totalPages}
        total={total}
        onPageChange={setPage}
        placeholder="Search videos…"
      />

      <section className="space-y-2">
        {videos.length === 0 ? (
          <p className="admin-empty">No videos match.</p>
        ) : (
          videos.map((video) => (
            <div key={video.id} className="admin-list-row">
              <div className="min-w-0 flex-1">
                <h2 className="font-medium text-zinc-100">{video.title}</h2>
                <p className="truncate text-sm text-zinc-500">{video.source_url}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="admin-btn-secondary"
                  onClick={() =>
                    setForm({
                      ...video,
                      category_ids: video.category_ids ?? [],
                    })
                  }
                >
                  <Pencil size={16} />
                  Edit
                </button>
                <button
                  type="button"
                  className="admin-btn-secondary"
                  disabled={busyId === video.id}
                  onClick={() => void postToTelegram(video)}
                >
                  <Send size={16} />
                  Post to Telegram Now
                </button>
                <button
                  type="button"
                  className="admin-btn-danger"
                  disabled={busyId === video.id}
                  onClick={() => void moveToTrash(video)}
                >
                  <Trash2 size={16} />
                  Trash
                </button>
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
