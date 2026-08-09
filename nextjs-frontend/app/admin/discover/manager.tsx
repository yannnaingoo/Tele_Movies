"use client";

import { useEffect, useMemo, useState } from "react";
import { Play, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { useConfirmDialog } from "@/components/admin/ConfirmDialog";
import Thumbnail, { proxyImageSrc } from "@/components/video/Thumbnail";

type Video = {
  id: string;
  title: string;
  source_url: string;
  stream_url?: string | null;
  embed_url?: string | null;
  thumbnail_url?: string | null;
  status: string;
};

type Category = {
  id: string;
  slug: string;
  name: string;
};

type Provider = {
  id: "eporner" | "redtube" | "xnxx" | "xvideos";
  display_name: string;
  kind: string;
  is_enabled: boolean;
};

const FALLBACK_CATEGORIES: Category[] = [
  { id: "asian", slug: "asian", name: "Asian" },
  { id: "japanese", slug: "japanese", name: "Japanese" },
  { id: "amateur", slug: "amateur", name: "Amateur" },
  { id: "milf", slug: "milf", name: "MILF" },
  { id: "3d-animation", slug: "3d-animation", name: "3D Animation" },
  { id: "myanmar", slug: "myanmar", name: "Myanmar" },
];

const FALLBACK_PROVIDERS: Provider[] = [
  { id: "eporner", display_name: "EPorner", kind: "api", is_enabled: true },
  { id: "redtube", display_name: "RedTube", kind: "api", is_enabled: true },
  { id: "xnxx", display_name: "XNXX", kind: "html", is_enabled: true },
  { id: "xvideos", display_name: "XVideos", kind: "html", is_enabled: true },
];

export default function DiscoverManager() {
  const [videos, setVideos] = useState<Video[]>([]);
  const [categories, setCategories] = useState<Category[]>(FALLBACK_CATEGORIES);
  const [providers, setProviders] = useState<Provider[]>(FALLBACK_PROVIDERS);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [running, setRunning] = useState(false);
  const [savingProviders, setSavingProviders] = useState(false);
  const [category, setCategory] = useState("asian");
  const [customCategory, setCustomCategory] = useState("");
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [inboxPage, setInboxPage] = useState(1);
  const [inboxTotal, setInboxTotal] = useState(0);
  const [inboxTotalPages, setInboxTotalPages] = useState(1);
  const { confirm, dialog } = useConfirmDialog();

  const INBOX_PAGE_SIZE = 50;

  const isCustomCategory = category === "__custom__";

  const unpublished = useMemo(
    () => videos.filter((video) => video.status === "pending" || video.status === "draft"),
    [videos],
  );
  const allSelected = unpublished.length > 0 && unpublished.every((video) => selected.has(video.id));
  const activeProviders = useMemo(
    () => providers.filter((item) => item.is_enabled).map((item) => item.id),
    [providers],
  );

  const scrapeTarget = useMemo(() => {
    const keywordTrim = keyword.trim();
    if (keywordTrim) {
      return { label: keywordTrim, source: "keyword" as const };
    }
    if (isCustomCategory) {
      const custom = customCategory.trim();
      return custom
        ? { label: custom, source: "custom" as const }
        : { label: "", source: "custom" as const };
    }
    const selectedCat = categories.find((item) => item.slug === category);
    return {
      label: selectedCat?.name || category,
      source: "preset" as const,
    };
  }, [keyword, isCustomCategory, customCategory, categories, category]);

  const load = async (nextInboxPage = inboxPage) => {
    const params = new URLSearchParams({
      page: String(nextInboxPage),
      pageSize: String(INBOX_PAGE_SIZE),
    });
    const response = await fetch(`/api/admin/discover?${params}`);
    const data = await response.json();
    setVideos(data.data ?? []);
    setInboxTotal(Number(data.total ?? 0));
    setInboxTotalPages(Math.max(1, Number(data.totalPages ?? 1)));
    setInboxPage(Number(data.page ?? nextInboxPage));
    setSelected(new Set());
    if (data.error) toast.error(String(data.error));
  };

  const loadCategories = async () => {
    try {
      const response = await fetch("/api/admin/categories");
      const data = await response.json();
      const rows = (data.data ?? []) as Category[];
      if (rows.length > 0) {
        setCategories(rows);
        if (
          category !== "__custom__" &&
          !rows.some((row) => row.slug === category || row.name === category)
        ) {
          setCategory(rows[0]?.slug || "asian");
        }
      }
    } catch {
      /* keep fallback list */
    }
  };

  const loadProviders = async () => {
    try {
      const response = await fetch("/api/admin/scraper-providers");
      const data = await response.json();
      const rows = (data.data ?? []) as Provider[];
      if (rows.length > 0) setProviders(rows);
      if (data.warning) toast.message(String(data.warning));
    } catch {
      /* keep fallback list */
    }
  };

  useEffect(() => {
    void load();
    void loadCategories();
    void loadProviders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggleProvider(id: Provider["id"]) {
    setProviders((previous) =>
      previous.map((item) =>
        item.id === id ? { ...item, is_enabled: !item.is_enabled } : item,
      ),
    );
  }

  async function saveProviders() {
    setSavingProviders(true);
    try {
      const response = await fetch("/api/admin/scraper-providers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          providers: providers.map((item) => ({
            id: item.id,
            is_enabled: item.is_enabled,
          })),
        }),
      });
      const data = await response.json();
      if (data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Failed to save providers.");
        return;
      }
      if (Array.isArray(data.data) && data.data.length) setProviders(data.data);
      toast.success("Provider toggles saved.");
      setStatus(
        `Providers saved: ${providers
          .filter((item) => item.is_enabled)
          .map((item) => item.display_name)
          .join(", ") || "none"}.`,
      );
    } catch {
      toast.error("Failed to save providers.");
    } finally {
      setSavingProviders(false);
    }
  }

  async function ensureCategory(label: string): Promise<{ slug: string; name: string } | null> {
    const name = label.trim();
    if (!name) return null;
    const slug = name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/[\s_]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80);
    if (!slug) return null;

    const existing = categories.find(
      (item) => item.slug === slug || item.name.toLowerCase() === name.toLowerCase(),
    );
    if (existing) return { slug: existing.slug, name: existing.name };

    try {
      const response = await fetch("/api/admin/categories", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, slug, sort_order: 200 }),
      });
      const data = await response.json();
      if (data.data?.slug) {
        setCategories((previous) => {
          if (previous.some((item) => item.slug === data.data.slug)) return previous;
          return [...previous, data.data as Category];
        });
        return { slug: data.data.slug, name: data.data.name || name };
      }
      // Unique conflict or similar — still scrape with slugified label.
      if (response.status === 400) {
        return { slug, name };
      }
    } catch {
      /* Serverless ingest also ensures categories */
    }
    return { slug, name };
  }

  async function run() {
    if (activeProviders.length === 0) {
      toast.error("Enable at least one provider before running the scraper.");
      return;
    }
    if (!scrapeTarget.label) {
      toast.error(
        isCustomCategory
          ? "Enter a custom category name, or type a keyword override."
          : "Choose a category or enter a keyword override.",
      );
      return;
    }

    setRunning(true);
    setStatus("Starting scraper…");
    try {
      // Persist toggles first so the in-process scrape reads the same provider set.
      await fetch("/api/admin/scraper-providers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          providers: providers.map((item) => ({
            id: item.id,
            is_enabled: item.is_enabled,
          })),
        }),
      });

      const ensured = await ensureCategory(scrapeTarget.label);
      const keywordTrim = keyword.trim();
      const payload = {
        // Prefer display label for tagging; keyword override also wins as search_term server-side.
        category: ensured?.name || scrapeTarget.label,
        keyword: keywordTrim || (isCustomCategory ? scrapeTarget.label : undefined),
        page,
        limit,
        active_providers: activeProviders,
      };

      const response = await fetch("/api/admin/scrape", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (data.error) {
        toast.error(String(data.error));
        setStatus(data.error);
        return;
      }
      const search =
        (data.options as { search_term?: string } | undefined)?.search_term || scrapeTarget.label;
      toast.success(`Scraper started for “${search}”.`);
      setStatus(
        `Scraper started for “${search}” (${scrapeTarget.source}) via ${activeProviders.join(", ")} · page ${page}, limit ${limit}. Refresh shortly.`,
      );
      void loadCategories();
    } catch {
      toast.error("Failed to start scraper.");
      setStatus("Failed to start scraper.");
    } finally {
      setRunning(false);
    }
  }

  async function publish(id: string) {
    const response = await fetch(`/api/admin/discover/${id}/publish`, { method: "POST" });
    const data = await response.json();
    if (data.error) {
      toast.error(String(data.error));
      setStatus(data.error);
      return;
    }
    toast.success(
      data.telegram === "queued_for_daily_post"
        ? "Published — queued for daily Telegram post."
        : `Published. Telegram: ${data.telegram}.`,
    );
    setStatus(
      data.message ||
        (data.telegram === "queued_for_daily_post"
          ? "Published. Queued for daily Telegram auto-poster."
          : `Published. Telegram: ${data.telegram}.`),
    );
    void load();
  }

  function toggleOne(id: string) {
    setSelected((previous) => {
      const next = new Set(previous);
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
    setSelected(new Set(unpublished.map((video) => video.id)));
  }

  async function bulkDelete() {
    const ids = unpublished.filter((video) => selected.has(video.id)).map((video) => video.id);
    if (ids.length === 0) {
      toast.error("Select one or more unpublished videos to delete.");
      return;
    }
    const ok = await confirm({
      title: "Delete discoveries?",
      description: `Delete ${ids.length} unpublished video${ids.length === 1 ? "" : "s"}? This cannot be undone.`,
      confirmLabel: "Delete selected",
    });
    if (!ok) return;

    setDeleting(true);
    try {
      const response = await fetch("/api/admin/discover/delete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const data = await response.json();
      if (data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Bulk delete failed.");
        return;
      }
      toast.success(`Deleted ${data.deleted ?? 0} unpublished video(s).`);
      void load();
    } catch {
      toast.error("Bulk delete failed.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="admin-page">
      {dialog}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="admin-page-intro">
          Review pending items before publishing them to your site and channel. Choose a category or
          keyword to scrape targeted listings instead of a generic feed.
        </p>
      </div>

      <section className="admin-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-zinc-100">Provider toggles</h2>
            <p className="text-sm text-zinc-400">
              Only providers switched On are scraped. Save preferences, or they are saved when you
              run the scraper.
            </p>
          </div>
          <button
            type="button"
            className="admin-btn-secondary"
            onClick={saveProviders}
            disabled={savingProviders}
          >
            {savingProviders ? "Saving…" : "Save provider settings"}
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {providers.map((provider) => (
            <label
              key={provider.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-950/50 px-3 py-2 text-sm text-zinc-200"
            >
              <span>
                <span className="font-medium">{provider.display_name}</span>
                <span className="mt-0.5 block text-xs uppercase tracking-wide text-zinc-500">
                  {provider.kind}
                </span>
              </span>
              <input
                type="checkbox"
                className="h-5 w-9 accent-rose-500"
                checked={provider.is_enabled}
                onChange={() => toggleProvider(provider.id)}
                aria-label={`Enable ${provider.display_name}`}
              />
            </label>
          ))}
        </div>
      </section>

      <section className="admin-card grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <label className="space-y-1 text-sm text-zinc-300">
          <span>Category</span>
          <select
            className="admin-input w-full"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {categories.map((item) => (
              <option key={item.id} value={item.slug}>
                {item.name}
              </option>
            ))}
            <option value="__custom__">Custom…</option>
          </select>
        </label>
        {isCustomCategory ? (
          <label className="space-y-1 text-sm text-zinc-300">
            <span>Custom category</span>
            <input
              className="admin-input w-full"
              placeholder="e.g. Japanese MILF"
              value={customCategory}
              onChange={(e) => setCustomCategory(e.target.value)}
            />
          </label>
        ) : null}
        <label
          className={`space-y-1 text-sm text-zinc-300 ${isCustomCategory ? "sm:col-span-2 lg:col-span-2" : "sm:col-span-1 lg:col-span-3"}`}
        >
          <span>Keyword override (optional)</span>
          <input
            className="admin-input w-full"
            placeholder="Wins over category — e.g. japanese milf"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
        </label>
        <label className="space-y-1 text-sm text-zinc-300">
          <span>Page</span>
          <input
            className="admin-input w-full"
            type="number"
            min={1}
            max={100}
            value={page}
            onChange={(e) => setPage(Math.max(1, Number(e.target.value) || 1))}
          />
        </label>
        <label className="space-y-1 text-sm text-zinc-300">
          <span>Limit</span>
          <input
            className="admin-input w-full"
            type="number"
            min={1}
            max={60}
            value={limit}
            onChange={(e) => setLimit(Math.max(1, Math.min(60, Number(e.target.value) || 20)))}
          />
        </label>
        <div className="flex flex-col justify-end gap-1 sm:col-span-2 lg:col-span-6">
          <p className="text-xs text-zinc-500">
            Scrape target:{" "}
            <span className="text-zinc-300">
              {scrapeTarget.label
                ? `“${scrapeTarget.label}” (${scrapeTarget.source})`
                : "none selected"}
            </span>
            {keyword.trim()
              ? " · Keyword override is used for both search and category tagging."
              : null}
          </p>
          <button
            className="admin-btn-primary w-fit"
            onClick={run}
            type="button"
            disabled={running || activeProviders.length === 0 || !scrapeTarget.label}
          >
            <Play size={16} />
            {running ? "Starting…" : "Run scraper now"}
          </button>
        </div>
      </section>

      {status && <p className="admin-status">{status}</p>}

      {unpublished.length > 0 && (
        <div className="admin-card flex flex-wrap items-center justify-between gap-3">
          <label className="admin-check">
            <input type="checkbox" checked={allSelected} onChange={toggleSelectAll} />
            Select all on this page ({unpublished.length}
            {inboxTotal > unpublished.length ? ` of ${inboxTotal}` : ""})
          </label>
          <button
            type="button"
            className="admin-btn-danger"
            onClick={bulkDelete}
            disabled={deleting || selected.size === 0}
          >
            <Trash2 size={16} />
            {deleting ? "Deleting…" : `Delete selected (${selected.size})`}
          </button>
        </div>
      )}

      {inboxTotalPages > 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-zinc-500">
          <span>
            Inbox page {inboxPage} of {inboxTotalPages} · {inboxTotal} pending
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              className="admin-btn-secondary !px-2.5 !py-1.5"
              disabled={inboxPage <= 1}
              onClick={() => void load(inboxPage - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              className="admin-btn-secondary !px-2.5 !py-1.5"
              disabled={inboxPage >= inboxTotalPages}
              onClick={() => void load(inboxPage + 1)}
            >
              Next
            </button>
          </div>
        </div>
      ) : null}

      <section className="space-y-3">
        {videos.length === 0 ? (
          <p className="admin-empty">No pending discoveries.</p>
        ) : (
          videos.map((video) => {
            const isUnpublished = video.status === "pending" || video.status === "draft";
            return (
              <article className="admin-card grid gap-4 sm:grid-cols-[auto_160px_1fr_auto]" key={video.id}>
                <label className="flex items-start pt-1">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-rose-600"
                    disabled={!isUnpublished}
                    checked={selected.has(video.id)}
                    onChange={() => toggleOne(video.id)}
                    aria-label={`Select ${video.title}`}
                  />
                </label>
                <Thumbnail
                  className="h-24 w-full rounded-lg object-cover"
                  src={video.thumbnail_url ? proxyImageSrc(video.thumbnail_url) : null}
                  alt={video.title}
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold text-zinc-100">{video.title}</h2>
                    <span
                      className={
                        video.status === "published" ? "admin-badge-success" : "admin-badge-warn"
                      }
                    >
                      {video.status}
                    </span>
                  </div>
                  <a
                    className="mt-2 block truncate text-sm text-rose-300 underline-offset-2 hover:underline"
                    href={video.source_url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {video.source_url}
                  </a>
                  <p className="mt-2 break-all text-xs text-zinc-500">
                    {video.stream_url || video.embed_url}
                  </p>
                </div>
                <button
                  className="admin-btn-success h-fit"
                  onClick={() => publish(video.id)}
                  type="button"
                >
                  <Upload size={16} />
                  Publish
                </button>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
