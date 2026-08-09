"use client";

import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { toast } from "sonner";
import {
  DEFAULT_UI_SETTINGS,
  LAYOUT_PACKAGES,
  UI_COLOR_PALETTES,
  packageForLayout,
  type LayoutStyle,
  type UiSettings,
} from "@/lib/ui/settings";

type ColorField = {
  key: keyof Pick<
    UiSettings,
    "primaryColor" | "backgroundColor" | "surfaceColor" | "textColor" | "mutedTextColor"
  >;
  label: string;
  help: string;
};

const COLOR_FIELDS: ColorField[] = [
  { key: "primaryColor", label: "Primary accent", help: "Buttons, badges, active states" },
  { key: "backgroundColor", label: "Page background", help: "Full-page canvas color" },
  { key: "surfaceColor", label: "Card / surface", help: "Cards, nav, panels" },
  { key: "textColor", label: "Primary text", help: "Titles and body copy" },
  { key: "mutedTextColor", label: "Muted text", help: "Secondary labels and meta" },
];

export default function AppearanceManager() {
  const [form, setForm] = useState<UiSettings>(DEFAULT_UI_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/api/settings/ui");
        const data = await response.json();
        if (data?.data) setForm(data.data as UiSettings);
      } catch {
        toast.error("Could not load UI settings.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const previewStyle = useMemo(
    () =>
      ({
        "--color-primary": form.primaryColor,
        "--color-bg": form.backgroundColor,
        "--color-card-bg": form.surfaceColor,
        "--color-text": form.textColor,
        "--color-muted": form.mutedTextColor,
      }) as CSSProperties,
    [form],
  );

  const activePackage = packageForLayout(form.layoutStyle);

  function patch<K extends keyof UiSettings>(key: K, value: UiSettings[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function applyLayoutPackage(layoutStyle: LayoutStyle) {
    const pkg = packageForLayout(layoutStyle);
    setForm((prev) => ({
      ...prev,
      layoutStyle: pkg.layoutStyle,
      navStyle: pkg.navStyle,
      theme: pkg.theme,
    }));
  }

  function applyPalette(id: string) {
    const palette = UI_COLOR_PALETTES.find((p) => p.id === id);
    if (!palette) return;
    setForm((prev) => ({
      ...prev,
      primaryColor: palette.primaryColor,
      backgroundColor: palette.backgroundColor,
      surfaceColor: palette.surfaceColor,
      textColor: palette.textColor,
      mutedTextColor: palette.mutedTextColor,
    }));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const response = await fetch("/api/settings/ui", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Could not save UI settings.");
        return;
      }
      setForm(data.data as UiSettings);
      toast.success("Appearance saved. Public layout and colors will update.");
    } catch {
      toast.error("Could not save UI settings.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <section className="card text-zinc-400">Loading appearance settings…</section>;
  }

  return (
    <form onSubmit={save} className="space-y-6">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-bold text-zinc-50">Appearance / UI Settings</h1>
        <p className="text-sm text-zinc-400">
          Choose one of 5 public templates. All themes use Logo · Home · Search · hamburger category drawer,
          and browse uses infinite scroll (no page numbers).
        </p>
      </header>

      <section className="card space-y-4">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-300">
            UI Template Selector
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Themes 1–5 map to <code className="text-zinc-400">layout_style</code>. Navigation is the simplified
            drawer chrome for every template.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {LAYOUT_PACKAGES.map((pkg) => {
            const active = form.layoutStyle === pkg.layoutStyle;
            return (
              <button
                key={pkg.id}
                type="button"
                onClick={() => applyLayoutPackage(pkg.layoutStyle)}
                className={`rounded-xl border p-4 text-left transition ${
                  active
                    ? "border-rose-500/60 bg-rose-500/10 ring-1 ring-rose-500/40"
                    : "border-zinc-800 bg-zinc-950/60 hover:border-zinc-600"
                }`}
              >
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  {pkg.shortLabel}
                </div>
                <div className="text-sm font-semibold text-zinc-100">{pkg.label}</div>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">{pkg.description}</p>
                <ul className="mt-3 space-y-1.5 text-[11px] text-zinc-500">
                  {pkg.bullets.map((bullet) => (
                    <li key={bullet} className="flex gap-2">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-zinc-600" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <span className="rounded bg-zinc-900 px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                    layout: {pkg.layoutStyle}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="card space-y-4">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-300">Preset palettes</h2>
          <p className="mt-1 text-xs text-zinc-500">One-click color schemes — refine with pickers below.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {UI_COLOR_PALETTES.map((palette) => (
            <button
              key={palette.id}
              type="button"
              onClick={() => applyPalette(palette.id)}
              className="inline-flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 hover:border-zinc-600"
            >
              <span className="flex -space-x-1">
                {[palette.primaryColor, palette.backgroundColor, palette.surfaceColor].map((c) => (
                  <span
                    key={c}
                    className="h-4 w-4 rounded-full border border-black/40"
                    style={{ background: c }}
                  />
                ))}
              </span>
              {palette.label}
            </button>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card space-y-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-300">Color customizer</h2>
          <div className="space-y-4">
            {COLOR_FIELDS.map((field) => (
              <label key={field.key} className="grid gap-1.5">
                <span className="text-sm font-medium text-zinc-200">{field.label}</span>
                <span className="text-xs text-zinc-500">{field.help}</span>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={form[field.key]}
                    onChange={(e) => patch(field.key, e.target.value)}
                    className="h-10 w-14 cursor-pointer rounded border border-zinc-700 bg-transparent p-1"
                  />
                  <input
                    type="text"
                    value={form[field.key]}
                    onChange={(e) => patch(field.key, e.target.value)}
                    pattern="^#[0-9A-Fa-f]{6}$"
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-sm uppercase outline-none focus:border-rose-500/50"
                  />
                </div>
              </label>
            ))}
          </div>
        </section>

        <section className="card space-y-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-300">Live preview</h2>
          <div
            className="overflow-hidden rounded-xl border border-white/10 p-5"
            style={{
              ...previewStyle,
              background: "var(--color-bg)",
              color: "var(--color-text)",
            }}
          >
            <div
              className="mb-3 rounded border px-3 py-2 text-xs"
              style={{
                borderColor: "color-mix(in srgb, var(--color-text) 12%, transparent)",
                background: "var(--color-card-bg)",
              }}
            >
              {form.navStyle === "side_sidebar"
                ? "Sidebar nav · vertical categories"
                : "Logo · Home · Search · Menu drawer"}
            </div>
            <div
              className="rounded-lg border p-4"
              style={{
                background: "var(--color-card-bg)",
                borderColor: "color-mix(in srgb, var(--color-text) 12%, transparent)",
              }}
            >
              <div className="text-xs uppercase tracking-wide" style={{ color: "var(--color-muted)" }}>
                {form.layoutStyle === "card_feed"
                  ? "Modern card feed"
                  : form.layoutStyle === "compact_grid"
                    ? "Minimalist compact grid"
                    : form.layoutStyle === "netflix_slider"
                      ? "Featured horizontal rows"
                      : form.layoutStyle === "minimal_compact"
                        ? "Compact list feed"
                        : "Default grid"}
              </div>
              <h3 className="mt-1 text-lg font-semibold">Featured video title</h3>
              <p className="mt-1 text-sm" style={{ color: "var(--color-muted)" }}>
                Preview of muted text, surfaces, and accent buttons with your palette.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="rounded-md px-3 py-1.5 text-sm font-semibold"
                  style={{ background: "var(--color-primary)", color: "#0a0a0a" }}
                >
                  Primary CTA
                </button>
                <span
                  className="rounded-md px-2 py-1 text-xs font-medium"
                  style={{
                    background: "color-mix(in srgb, var(--color-primary) 18%, transparent)",
                    color: "var(--color-primary)",
                  }}
                >
                  Active badge
                </span>
              </div>
            </div>
            <p className="mt-3 text-xs" style={{ color: "var(--color-muted)" }}>
              Layout:{" "}
              <span className="font-medium" style={{ color: "var(--color-text)" }}>
                {activePackage.label}
              </span>
            </p>
          </div>
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
        >
          {saving ? "Saving…" : "Save appearance"}
        </button>
        <button
          type="button"
          onClick={() => setForm(DEFAULT_UI_SETTINGS)}
          className="rounded-lg border border-zinc-700 px-4 py-2.5 text-sm text-zinc-300 hover:bg-zinc-900"
        >
          Reset to defaults
        </button>
      </div>
    </form>
  );
}
