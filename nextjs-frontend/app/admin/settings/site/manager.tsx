"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  DEFAULT_SITE_IDENTITY,
  type LogoType,
  type SiteIdentity,
} from "@/lib/ui/siteIdentity";

export default function SiteIdentityManager() {
  const [form, setForm] = useState<SiteIdentity>(DEFAULT_SITE_IDENTITY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/api/settings/site-identity");
        const data = await response.json();
        if (data?.data) setForm(data.data as SiteIdentity);
      } catch {
        toast.error("Could not load site identity.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    return () => {
      if (localPreview) URL.revokeObjectURL(localPreview);
    };
  }, [localPreview]);

  const previewSrc = localPreview || form.logoImageUrl;

  async function onUpload(file: File | null) {
    if (!file) return;
    setUploading(true);
    if (localPreview) URL.revokeObjectURL(localPreview);
    setLocalPreview(URL.createObjectURL(file));

    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/api/settings/site-identity/upload", {
        method: "POST",
        body,
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Upload failed.");
        setLocalPreview(null);
        return;
      }
      const next = (data.data as SiteIdentity) ?? {
        ...form,
        logoImageUrl: data.logoImageUrl as string,
      };
      setForm(next);
      setLocalPreview(null);
      toast.success("Logo image uploaded.");
    } catch {
      toast.error("Upload failed.");
      setLocalPreview(null);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (form.logoType === "image" && !form.logoImageUrl) {
      toast.error("Upload a logo image first, or switch to Text Logo.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/settings/site-identity", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Could not save settings.");
        return;
      }
      setForm(data.data as SiteIdentity);
      toast.success("Site identity saved.");
    } catch {
      toast.error("Could not save settings.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <section className="card text-zinc-400">Loading site settings…</section>;
  }

  return (
    <form onSubmit={save} className="space-y-6">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-bold text-zinc-50">Site Identity</h1>
        <p className="text-sm text-zinc-400">
          Control the public header brand — text name or uploaded logo image (PNG, JPG, SVG).
        </p>
      </header>

      <section className="card space-y-4">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-300">Logo type</h2>
          <p className="mt-1 text-xs text-zinc-500">Choose what appears in the top navigation brand spot.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              {
                id: "text" as LogoType,
                label: "Text Logo",
                help: "Show the site name with the existing header typography.",
              },
              {
                id: "image" as LogoType,
                label: "Image Logo",
                help: "Show an uploaded PNG, JPG, or SVG image.",
              },
            ] as const
          ).map((option) => {
            const active = form.logoType === option.id;
            return (
              <label
                key={option.id}
                className={`cursor-pointer rounded-xl border p-4 transition ${
                  active
                    ? "border-rose-500/60 bg-rose-500/10 ring-1 ring-rose-500/40"
                    : "border-zinc-800 bg-zinc-950/60 hover:border-zinc-600"
                }`}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="logoType"
                    value={option.id}
                    checked={active}
                    onChange={() => setForm((prev) => ({ ...prev, logoType: option.id }))}
                  />
                  <span className="text-sm font-semibold text-zinc-100">{option.label}</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-zinc-400">{option.help}</p>
              </label>
            );
          })}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card space-y-4">
          <label className="grid gap-1.5">
            <span className="text-sm font-medium text-zinc-200">Site name (text logo)</span>
            <span className="text-xs text-zinc-500">Also used for browser title and image alt text.</span>
            <input
              className="admin-input"
              value={form.siteName}
              maxLength={80}
              required
              onChange={(e) => setForm((prev) => ({ ...prev, siteName: e.target.value }))}
              placeholder="Video Watch"
            />
          </label>

          <div className="grid gap-1.5">
            <span className="text-sm font-medium text-zinc-200">Logo image</span>
            <span className="text-xs text-zinc-500">PNG, JPG, SVG, or WebP · max 2MB</span>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/svg+xml,image/webp,.png,.jpg,.jpeg,.svg,.webp"
              className="block w-full text-sm text-zinc-300 file:mr-3 file:rounded-lg file:border-0 file:bg-zinc-800 file:px-3 file:py-2 file:text-sm file:text-zinc-100 hover:file:bg-zinc-700"
              disabled={uploading}
              onChange={(e) => void onUpload(e.target.files?.[0] ?? null)}
            />
            {form.logoImageUrl && (
              <p className="truncate font-mono text-[11px] text-zinc-500">{form.logoImageUrl}</p>
            )}
          </div>
        </section>

        <section className="card space-y-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-300">Header preview</h2>
          <div
            className="overflow-hidden rounded-xl border border-white/10 px-4 py-3"
            style={{
              background: "var(--color-bg, #09090b)",
              borderColor: "rgba(255,255,255,0.1)",
            }}
          >
            <div className="flex items-center gap-4">
              {form.logoType === "image" && previewSrc ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewSrc}
                  alt={form.siteName}
                  className="h-9 w-auto max-w-[12rem] object-contain object-left"
                />
              ) : (
                <span
                  className="font-display text-xl tracking-wide sm:text-2xl"
                  style={{ color: "color-mix(in srgb, #f59e0b 35%, #fafafa)" }}
                >
                  {form.siteName || "Video Watch"}
                </span>
              )}
              <span className="hidden text-sm text-zinc-500 sm:inline">Home · Browse · Search…</span>
            </div>
          </div>
          {form.logoType === "image" && !previewSrc && (
            <p className="text-xs text-amber-300/90">Upload an image to preview the Image Logo mode.</p>
          )}
          {uploading && <p className="text-xs text-zinc-500">Uploading…</p>}
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={saving || uploading}
          className="rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
        >
          {saving ? "Saving…" : "Save site identity"}
        </button>
        <button
          type="button"
          onClick={() => setForm(DEFAULT_SITE_IDENTITY)}
          className="rounded-lg border border-zinc-700 px-4 py-2.5 text-sm text-zinc-300 hover:bg-zinc-900"
        >
          Reset to defaults
        </button>
      </div>
    </form>
  );
}
