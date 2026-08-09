"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, Upload, Archive } from "lucide-react";
import { toast } from "sonner";
import { useConfirmDialog } from "@/components/admin/ConfirmDialog";

type SectionMeta = {
  id: string;
  label: string;
  description: string;
  group: "telegram" | "ops" | "site";
};

const GROUP_LABEL: Record<SectionMeta["group"], string> = {
  telegram: "Telegram",
  ops: "Operations",
  site: "Site",
};

export default function BackupManager() {
  const [sections, setSections] = useState<SectionMeta[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { confirm, dialog } = useConfirmDialog();

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/api/admin/backup?sections=telegram_channels");
        const data = await response.json();
        if (!response.ok || data.error) {
          setLoadError(typeof data.error === "string" ? data.error : "Failed to load backup API.");
          return;
        }
        const available: SectionMeta[] = data.availableSections ?? [];
        setSections(available);
        const telegramIds = available.filter((s) => s.group === "telegram").map((s) => s.id);
        setSelected(new Set(telegramIds));
        setLoadError(null);
      } catch {
        setLoadError("Failed to load backup API.");
      }
    })();
  }, []);

  const grouped = useMemo(() => {
    const map = new Map<SectionMeta["group"], SectionMeta[]>();
    for (const section of sections) {
      const list = map.get(section.group) ?? [];
      list.push(section);
      map.set(section.group, list);
    }
    return map;
  }, [sections]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectGroup(group: SectionMeta["group"]) {
    const ids = sections.filter((s) => s.group === group).map((s) => s.id);
    setSelected((prev) => {
      const next = new Set(prev);
      const allSelected = ids.every((id) => next.has(id));
      for (const id of ids) {
        if (allSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }

  async function exportBackup() {
    if (selected.size === 0) {
      toast.error("Select at least one section.");
      return;
    }
    setBusy(true);
    try {
      const params = new URLSearchParams({
        sections: [...selected].join(","),
        download: "1",
      });
      const response = await fetch(`/api/admin/backup?${params}`);
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        toast.error(typeof data.error === "string" ? data.error : "Export failed.");
        return;
      }
      const blob = await response.blob();
      const disposition = response.headers.get("content-disposition") || "";
      const match = /filename="([^"]+)"/.exec(disposition);
      const filename = match?.[1] || `mmtele-backup-${Date.now()}.json`;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${selected.size} section(s).`);
    } catch {
      toast.error("Export failed.");
    } finally {
      setBusy(false);
    }
  }

  async function importFile(file: File) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      toast.error("Could not parse JSON file.");
      return;
    }

    const ok = await confirm({
      title: "Import backup?",
      description:
        "Selected sections will be written into the database. Telegram buttons and navigation links are replaced entirely. Cron heartbeat is not restored. Continue?",
      confirmLabel: "Import",
      danger: true,
    });
    if (!ok) return;

    setBusy(true);
    try {
      const response = await fetch("/api/admin/backup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          payload: parsed,
          sections: [...selected],
        }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Import failed.");
        return;
      }
      const summary = Object.entries(data.imported ?? {})
        .map(([key, value]) => `${key}: ${String(value)}`)
        .join(" · ");
      toast.success(summary || "Import complete.");
      if (Array.isArray(data.warnings) && data.warnings.length > 0) {
        toast.message(data.warnings.join(" "));
      }
    } catch {
      toast.error("Import failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-page">
      {dialog}
      <p className="admin-page-intro">
        Download a JSON backup of Telegram channels, titles, schedule settings, and optional site
        config. Import restores selected sections onto this environment.
      </p>

      {loadError && (
        <p className="rounded-lg border border-amber-900/50 bg-amber-950/30 px-3 py-2 text-sm text-amber-100">
          {loadError}
        </p>
      )}

      <section className="admin-card space-y-4">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 rounded-lg border border-zinc-800 bg-zinc-900/60 p-2 text-sky-300">
            <Archive size={18} />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Sections to include</h2>
            <p className="mt-1 text-xs text-zinc-500">
              Telegram pack is selected by default. Videos and scrapes are not included.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          {(["telegram", "ops", "site"] as const).map((group) => {
            const items = grouped.get(group) ?? [];
            if (items.length === 0) return null;
            return (
              <div key={group} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                    {GROUP_LABEL[group]}
                  </p>
                  <button
                    type="button"
                    className="text-xs text-zinc-400 hover:text-zinc-200"
                    onClick={() => selectGroup(group)}
                  >
                    Toggle group
                  </button>
                </div>
                <ul className="space-y-2">
                  {items.map((section) => (
                    <li key={section.id}>
                      <label className="admin-check rounded-lg border border-zinc-800 bg-zinc-950/40 px-3 py-2">
                        <input
                          type="checkbox"
                          checked={selected.has(section.id)}
                          onChange={() => toggle(section.id)}
                        />
                        <span className="min-w-0">
                          <span className="block font-medium text-zinc-200">{section.label}</span>
                          <span className="block text-xs font-normal text-zinc-500">
                            {section.description}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>

        <div className="admin-actions">
          <button
            type="button"
            className="admin-btn-primary"
            disabled={busy || selected.size === 0}
            onClick={() => void exportBackup()}
          >
            <Download size={16} />
            {busy ? "Working…" : "Download JSON backup"}
          </button>

          <label className={`admin-btn-secondary cursor-pointer ${busy ? "pointer-events-none opacity-50" : ""}`}>
            <Upload size={16} />
            Import JSON…
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void importFile(file);
              }}
            />
          </label>
        </div>
      </section>
    </div>
  );
}
