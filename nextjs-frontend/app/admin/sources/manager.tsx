"use client";

import { useEffect, useState } from "react";
import { Pencil, Plus, Save, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useConfirmDialog } from "@/components/admin/ConfirmDialog";

type Selectors = {
  listing: {
    item_selector: string;
    link_attr: string;
    url_regex: string | null;
    url_template: string | null;
    same_host_only: boolean;
    path_regex: string | null;
  };
  detail: {
    title_selector: string;
    title_attr: string | null;
    description_selector: string | null;
    description_attr: string | null;
    thumbnail_selector: string | null;
    thumbnail_attr: string | null;
    stream_selector: string | null;
    stream_attr: string | null;
    embed_selector: string | null;
    embed_attr: string | null;
  };
  fallbacks: {
    playback_heuristics: boolean;
    thumbnail_heuristics: boolean;
  };
};

type Source = {
  id?: string;
  name: string;
  display_name: string;
  base_url: string;
  listing_url: string;
  is_enabled: boolean;
  max_detail_pages: number;
  selectors: Selectors;
  notes?: string | null;
};

const emptySelectors = (): Selectors => ({
  listing: {
    item_selector: "a[href]",
    link_attr: "href",
    url_regex: null,
    url_template: null,
    same_host_only: true,
    path_regex: null,
  },
  detail: {
    title_selector: "h1",
    title_attr: null,
    description_selector: "meta[name=description]",
    description_attr: "content",
    thumbnail_selector: "meta[property='og:image']",
    thumbnail_attr: "content",
    stream_selector: "video[src], video source[src]",
    stream_attr: "src",
    embed_selector: "iframe[src]",
    embed_attr: "src",
  },
  fallbacks: {
    playback_heuristics: true,
    thumbnail_heuristics: true,
  },
});

const emptyForm = (): Source => ({
  name: "",
  display_name: "",
  base_url: "https://",
  listing_url: "https://",
  is_enabled: true,
  max_detail_pages: 5,
  selectors: emptySelectors(),
  notes: "",
});

function nullIfBlank(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export default function SourcesManager() {
  const [sources, setSources] = useState<Source[]>([]);
  const [form, setForm] = useState<Source>(emptyForm());
  const [advancedJson, setAdvancedJson] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [status, setStatus] = useState("");
  const [detectUrl, setDetectUrl] = useState("");
  const [detecting, setDetecting] = useState(false);
  const { confirm, dialog } = useConfirmDialog();

  const load = async () => {
    const response = await fetch("/api/admin/sources");
    const data = await response.json();
    setSources(data.data ?? []);
    if (data.error) toast.error(String(data.error));
  };

  useEffect(() => {
    void load();
  }, []);

  const setField = <K extends keyof Source>(key: K, value: Source[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  const setListing = (key: keyof Selectors["listing"], value: string | boolean | null) => {
    setForm((previous) => ({
      ...previous,
      selectors: { ...previous.selectors, listing: { ...previous.selectors.listing, [key]: value } },
    }));
  };

  const setDetail = (key: keyof Selectors["detail"], value: string | null) => {
    setForm((previous) => ({
      ...previous,
      selectors: { ...previous.selectors, detail: { ...previous.selectors.detail, [key]: value } },
    }));
  };

  const setFallback = (key: keyof Selectors["fallbacks"], value: boolean) => {
    setForm((previous) => ({
      ...previous,
      selectors: { ...previous.selectors, fallbacks: { ...previous.selectors.fallbacks, [key]: value } },
    }));
  };

  function edit(source: Source) {
    setForm({
      ...source,
      notes: source.notes ?? "",
      selectors: {
        listing: { ...emptySelectors().listing, ...source.selectors?.listing },
        detail: { ...emptySelectors().detail, ...source.selectors?.detail },
        fallbacks: { ...emptySelectors().fallbacks, ...source.selectors?.fallbacks },
      },
    });
    setAdvancedJson(JSON.stringify(source.selectors ?? emptySelectors(), null, 2));
    setStatus(`Editing ${source.display_name}`);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    let selectors = form.selectors;
    if (showAdvanced && advancedJson.trim()) {
      try {
        selectors = JSON.parse(advancedJson) as Selectors;
      } catch {
        setStatus("Advanced selectors JSON is invalid.");
        return;
      }
    }

    const payload = {
      ...form,
      notes: nullIfBlank(form.notes ?? ""),
      selectors: {
        ...selectors,
        listing: {
          ...selectors.listing,
          url_regex: nullIfBlank(String(selectors.listing.url_regex ?? "")),
          url_template: nullIfBlank(String(selectors.listing.url_template ?? "")),
          path_regex: nullIfBlank(String(selectors.listing.path_regex ?? "")),
        },
        detail: {
          ...selectors.detail,
          title_attr: nullIfBlank(String(selectors.detail.title_attr ?? "")),
          description_selector: nullIfBlank(String(selectors.detail.description_selector ?? "")),
          description_attr: nullIfBlank(String(selectors.detail.description_attr ?? "")),
          thumbnail_selector: nullIfBlank(String(selectors.detail.thumbnail_selector ?? "")),
          thumbnail_attr: nullIfBlank(String(selectors.detail.thumbnail_attr ?? "")),
          stream_selector: nullIfBlank(String(selectors.detail.stream_selector ?? "")),
          stream_attr: nullIfBlank(String(selectors.detail.stream_attr ?? "")),
          embed_selector: nullIfBlank(String(selectors.detail.embed_selector ?? "")),
          embed_attr: nullIfBlank(String(selectors.detail.embed_attr ?? "")),
        },
      },
    };

    const response = await fetch("/api/admin/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (data.error) {
      toast.error(typeof data.error === "string" ? data.error : "Could not save source.");
      setStatus(JSON.stringify(data.error));
      return;
    }
    toast.success("Source saved.");
    setStatus("Source saved.");
    setForm(emptyForm());
    setAdvancedJson("");
    setShowAdvanced(false);
    void load();
  }

  async function toggleEnabled(source: Source) {
    const response = await fetch("/api/admin/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...source, is_enabled: !source.is_enabled }),
    });
    const data = await response.json();
    if (data.error) {
      toast.error(typeof data.error === "string" ? data.error : "Update failed.");
      return;
    }
    toast.success(`${source.display_name} ${!source.is_enabled ? "enabled" : "disabled"}.`);
    setStatus(`${source.display_name} ${!source.is_enabled ? "enabled" : "disabled"}.`);
    void load();
  }

  async function remove(source: Source) {
    if (!source.id) return;
    const ok = await confirm({
      title: "Delete source?",
      description: `Delete “${source.display_name}”? Historical videos are kept.`,
      confirmLabel: "Delete source",
    });
    if (!ok) return;
    const response = await fetch("/api/admin/sources", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: source.id, delete: true }),
    });
    const data = await response.json();
    if (data.error) {
      toast.error(typeof data.error === "string" ? data.error : "Delete failed.");
      return;
    }
    toast.success("Source deleted.");
    setStatus("Source deleted.");
    setForm(emptyForm());
    void load();
  }

  async function autoDetect() {
    const target = (detectUrl || form.listing_url || form.base_url).trim();
    if (!target || target === "https://") {
      setStatus("Enter a target https URL to auto-detect.");
      return;
    }
    setDetecting(true);
    setStatus("Detecting selectors…");
    try {
      const response = await fetch("/api/admin/sources/auto-detect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: target }),
      });
      const data = await response.json();
      if (data.error || !data.data) {
        setStatus(typeof data.error === "string" ? data.error : "Auto-detect failed.");
        return;
      }
      const detected = data.data as {
        display_name: string;
        name: string;
        base_url: string;
        listing_url: string;
        notes: string;
        page_kind: string;
        sample_listing_urls?: string[];
        selectors: Selectors;
        confidence?: Record<string, string>;
      };
      setForm((previous) => ({
        ...previous,
        display_name: previous.display_name || detected.display_name,
        name: previous.id ? previous.name : previous.name || detected.name,
        base_url: detected.base_url,
        listing_url: detected.listing_url,
        is_enabled: previous.id ? previous.is_enabled : true,
        notes: detected.notes,
        selectors: {
          listing: { ...emptySelectors().listing, ...detected.selectors.listing },
          detail: { ...emptySelectors().detail, ...detected.selectors.detail },
          fallbacks: { ...emptySelectors().fallbacks, ...detected.selectors.fallbacks },
        },
      }));
      setAdvancedJson(JSON.stringify(detected.selectors, null, 2));
      setDetectUrl(target);
      const samples = detected.sample_listing_urls?.slice(0, 3).join(", ") || "none";
      setStatus(
        `Auto-detected (${detected.page_kind}). Listing confidence: ${detected.confidence?.listing ?? "?"}. Sample links: ${samples}. Review before saving.`,
      );
    } catch {
      setStatus("Auto-detect request failed.");
    } finally {
      setDetecting(false);
    }
  }

  return (
    <div className="admin-page">
      {dialog}
      <p className="admin-page-intro">
        Add sites with CSS selectors. Enabled sources are scraped when you run the worker — no new
        Python files required.
      </p>

      <form onSubmit={save} className="admin-card grid gap-5">
        <div className="admin-card-muted space-y-3 border-amber-800/40 bg-amber-950/10">
          <p className="text-sm text-zinc-300">
            Paste a listing or video page URL, then auto-detect CSS selectors.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              className="admin-input min-w-[16rem] flex-1"
              type="url"
              placeholder="https://example.com/"
              value={detectUrl}
              onChange={(e) => setDetectUrl(e.target.value)}
            />
            <button
              type="button"
              className="admin-btn-secondary"
              onClick={autoDetect}
              disabled={detecting}
            >
              <Sparkles size={16} />
              {detecting ? "Detecting…" : "Auto-Detect"}
            </button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="admin-label">
            Display name
            <input
              className="admin-input"
              required
              value={form.display_name}
              onChange={(e) => setField("display_name", e.target.value)}
            />
          </label>
          <label className="admin-label">
            Slug name
            <input
              className="admin-input"
              required
              pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
              placeholder="my-source"
              value={form.name}
              onChange={(e) => setField("name", e.target.value)}
              disabled={Boolean(form.id)}
            />
          </label>
          <label className="admin-label">
            Base URL
            <input
              className="admin-input"
              required
              type="url"
              value={form.base_url}
              onChange={(e) => setField("base_url", e.target.value)}
            />
          </label>
          <label className="admin-label">
            Listing URL
            <input
              className="admin-input"
              required
              type="url"
              value={form.listing_url}
              onChange={(e) => setField("listing_url", e.target.value)}
            />
          </label>
          <label className="admin-label">
            Max detail pages
            <input
              className="admin-input"
              type="number"
              min={1}
              max={500}
              value={form.max_detail_pages}
              onChange={(e) => setField("max_detail_pages", Number(e.target.value))}
            />
          </label>
          <label className="admin-check self-end pb-2">
            <input
              type="checkbox"
              checked={form.is_enabled}
              onChange={(e) => setField("is_enabled", e.target.checked)}
            />
            Enabled for scraping
          </label>
        </div>

        <fieldset className="admin-fieldset">
          <legend>Listing selectors</legend>
          <label className="admin-label">
            Item CSS selector
            <input
              className="admin-input"
              required
              value={form.selectors.listing.item_selector}
              onChange={(e) => setListing("item_selector", e.target.value)}
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="admin-label">
              Link attribute
              <input
                className="admin-input"
                value={form.selectors.listing.link_attr}
                onChange={(e) => setListing("link_attr", e.target.value)}
              />
            </label>
            <label className="admin-label">
              Path regex
              <input
                className="admin-input"
                placeholder="^/\d+/?$"
                value={form.selectors.listing.path_regex ?? ""}
                onChange={(e) => setListing("path_regex", nullIfBlank(e.target.value))}
              />
            </label>
            <label className="admin-label">
              URL regex
              <input
                className="admin-input"
                value={form.selectors.listing.url_regex ?? ""}
                onChange={(e) => setListing("url_regex", nullIfBlank(e.target.value))}
              />
            </label>
            <label className="admin-label">
              URL template
              <input
                className="admin-input"
                placeholder="view?id={1}"
                value={form.selectors.listing.url_template ?? ""}
                onChange={(e) => setListing("url_template", nullIfBlank(e.target.value))}
              />
            </label>
          </div>
          <label className="admin-check">
            <input
              type="checkbox"
              checked={form.selectors.listing.same_host_only}
              onChange={(e) => setListing("same_host_only", e.target.checked)}
            />
            Same host only
          </label>
        </fieldset>

        <fieldset className="admin-fieldset">
          <legend>Detail selectors</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ["title_selector", "Title selector", true],
                ["title_attr", "Title attribute", false],
                ["description_selector", "Description selector", false],
                ["description_attr", "Description attribute", false],
                ["thumbnail_selector", "Thumbnail selector", false],
                ["thumbnail_attr", "Thumbnail attribute", false],
                ["stream_selector", "Stream selector", false],
                ["stream_attr", "Stream attribute", false],
                ["embed_selector", "Embed selector", false],
                ["embed_attr", "Embed attribute", false],
              ] as const
            ).map(([key, label, required]) => (
              <label key={key} className="admin-label">
                {label}
                <input
                  className="admin-input"
                  required={required}
                  value={(form.selectors.detail[key] as string | null) ?? ""}
                  onChange={(e) => setDetail(key, required ? e.target.value : nullIfBlank(e.target.value))}
                />
              </label>
            ))}
          </div>
          <div className="flex flex-wrap gap-4">
            <label className="admin-check">
              <input
                type="checkbox"
                checked={form.selectors.fallbacks.playback_heuristics}
                onChange={(e) => setFallback("playback_heuristics", e.target.checked)}
              />
              Playback heuristics
            </label>
            <label className="admin-check">
              <input
                type="checkbox"
                checked={form.selectors.fallbacks.thumbnail_heuristics}
                onChange={(e) => setFallback("thumbnail_heuristics", e.target.checked)}
              />
              Thumbnail heuristics
            </label>
          </div>
        </fieldset>

        <label className="admin-label">
          Notes
          <textarea
            className="admin-textarea"
            value={form.notes ?? ""}
            onChange={(e) => setField("notes", e.target.value)}
          />
        </label>

        <button
          type="button"
          className="admin-btn-ghost w-fit"
          onClick={() => {
            setShowAdvanced((v) => !v);
            if (!advancedJson) setAdvancedJson(JSON.stringify(form.selectors, null, 2));
          }}
        >
          {showAdvanced ? "Hide" : "Show"} advanced selectors JSON
        </button>
        {showAdvanced && (
          <textarea
            className="admin-textarea min-h-48 font-mono text-xs"
            value={advancedJson}
            onChange={(e) => setAdvancedJson(e.target.value)}
          />
        )}

        <div className="flex flex-wrap gap-2">
          <button className="admin-btn-primary" type="submit">
            {form.id ? <Save size={16} /> : <Plus size={16} />}
            {form.id ? "Update source" : "Add source"}
          </button>
          {form.id && (
            <button type="button" className="admin-btn-secondary" onClick={() => setForm(emptyForm())}>
              Cancel edit
            </button>
          )}
        </div>
        {status && <p className="admin-status">{status}</p>}
      </form>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-zinc-100">Configured sources</h2>
        {sources.length === 0 ? (
          <p className="admin-empty">No sources yet. Apply migration 004 or add one above.</p>
        ) : (
          sources.map((source) => (
            <article className="admin-list-row" key={source.id}>
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => edit(source)}>
                <div className="flex flex-wrap items-center gap-2">
                  <b className="text-zinc-100">{source.display_name}</b>
                  <span className="text-sm text-zinc-500">{source.name}</span>
                  {source.is_enabled ? (
                    <span className="admin-badge-success">Enabled</span>
                  ) : (
                    <span className="admin-badge-muted">Disabled</span>
                  )}
                </div>
                <p className="mt-1 truncate text-sm text-zinc-500">{source.listing_url}</p>
              </button>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="admin-btn-secondary"
                  onClick={() => toggleEnabled(source)}
                >
                  {source.is_enabled ? "Disable" : "Enable"}
                </button>
                <button type="button" className="admin-btn-secondary" onClick={() => edit(source)}>
                  <Pencil size={16} />
                  Edit
                </button>
                <button type="button" className="admin-btn-danger" onClick={() => remove(source)}>
                  <Trash2 size={16} />
                  Delete
                </button>
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
