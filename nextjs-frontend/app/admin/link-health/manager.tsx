"use client";

import { FormEvent, useEffect, useState } from "react";
import { Link2Off, Play, RefreshCw, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { useConfirmDialog } from "@/components/admin/ConfirmDialog";

type LinkAction = "disable" | "unpublish" | "flag_only";

type Settings = {
  enabled: boolean;
  action: LinkAction;
  fail_threshold: number;
  batch_limit: number;
  updated_at: string | null;
};

type BrokenRow = {
  id: string;
  title: string;
  status: string;
  is_active: boolean;
  link_check_fail_count: number;
  link_last_checked_at: string | null;
  link_last_status: string | null;
};

function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export default function LinkHealthManager() {
  const [settings, setSettings] = useState<Settings>({
    enabled: true,
    action: "disable",
    fail_threshold: 2,
    batch_limit: 40,
    updated_at: null,
  });
  const [broken, setBroken] = useState<BrokenRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { confirm, dialog } = useConfirmDialog();

  const load = async () => {
    const response = await fetch("/api/admin/link-health");
    const data = await response.json();
    if (!response.ok || data.error) {
      setLoadError(typeof data.error === "string" ? data.error : "Failed to load link health.");
      return;
    }
    setLoadError(null);
    if (data.settings) setSettings(data.settings);
    setBroken(data.broken ?? []);
  };

  useEffect(() => {
    void load();
  }, []);

  async function saveSettings(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await fetch("/api/admin/link-health", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          enabled: settings.enabled,
          action: settings.action,
          fail_threshold: settings.fail_threshold,
          batch_limit: settings.batch_limit,
        }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Save failed.");
        return;
      }
      setSettings(data.settings ?? settings);
      toast.success("Link health auto-actions saved.");
    } finally {
      setBusy(false);
    }
  }

  async function runCheck() {
    const ok = await confirm({
      title: "Run broken-link check now?",
      description: `Probe up to ${settings.batch_limit} published videos. Auto-action: ${
        settings.enabled ? settings.action : "paused (record only)"
      }.`,
      confirmLabel: "Run check",
      danger: false,
    });
    if (!ok) return;

    setRunning(true);
    try {
      const response = await fetch("/api/admin/link-health", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "run" }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Check failed.");
        return;
      }
      const r = data.result;
      toast.success(
        `Checked ${r.checked}: ${r.healthy} healthy, ${r.failed} failed` +
          (r.deactivated ? `, ${r.deactivated} disabled` : "") +
          (r.unpublished ? `, ${r.unpublished} unpublished` : "") +
          (r.flagged ? `, ${r.flagged} flagged` : ""),
      );
      setBroken(data.broken ?? []);
    } finally {
      setRunning(false);
    }
  }

  async function reactivate(row: BrokenRow) {
    const ok = await confirm({
      title: "Reactivate this video?",
      description: `Restore “${row.title}” as published and active. Fail count will reset.`,
      confirmLabel: "Reactivate",
      danger: false,
    });
    if (!ok) return;

    setBusy(true);
    try {
      const response = await fetch("/api/admin/link-health", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "reactivate", id: row.id }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Reactivate failed.");
        return;
      }
      toast.success("Video reactivated.");
      setBroken(data.broken ?? []);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-page">
      {dialog}
      <p className="admin-page-intro">
        Automatically hide or unpublish videos when stream/embed links die. Daily cron at 03:30 UTC
        also runs this check.
      </p>

      {loadError && (
        <p className="rounded-lg border border-amber-900/50 bg-amber-950/30 px-3 py-2 text-sm text-amber-100">
          {loadError}
        </p>
      )}

      <form onSubmit={(e) => void saveSettings(e)} className="admin-card space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-lg border border-zinc-800 bg-zinc-900/60 p-2 text-rose-300">
              <Link2Off size={18} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Broken-link auto-actions</h2>
              <p className="mt-1 text-xs text-zinc-500">
                Hard fails (404/403/410) trigger immediately; soft fails need the threshold. Save
                settings, then optionally run a check now.
              </p>
              {settings.updated_at && (
                <p className="mt-1 text-xs text-zinc-600">
                  Last saved {formatWhen(settings.updated_at)}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            className="admin-btn-secondary"
            disabled={running || busy}
            onClick={() => void runCheck()}
          >
            <Play size={16} className={running ? "animate-pulse" : undefined} />
            {running ? "Checking…" : "Run check now"}
          </button>
        </div>

        <label className="admin-check">
          <input
            type="checkbox"
            checked={settings.enabled}
            onChange={(e) => setSettings((s) => ({ ...s, enabled: e.target.checked }))}
          />
          Auto-actions enabled
        </label>

        <label className="admin-label">
          <span>When a link is confirmed broken</span>
          <select
            className="admin-input"
            value={settings.action}
            onChange={(e) =>
              setSettings((s) => ({ ...s, action: e.target.value as LinkAction }))
            }
          >
            <option value="disable">Disable — hide from public (keep published)</option>
            <option value="unpublish">Unpublish — hide + set status to draft</option>
            <option value="flag_only">Flag only — record failure, do not hide</option>
          </select>
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="admin-label">
            <span>Fail threshold (soft fails)</span>
            <input
              className="admin-input"
              type="number"
              min={1}
              max={10}
              value={settings.fail_threshold}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  fail_threshold: Number(e.target.value) || 1,
                }))
              }
            />
          </label>
          <label className="admin-label">
            <span>Batch size per run</span>
            <input
              className="admin-input"
              type="number"
              min={1}
              max={100}
              value={settings.batch_limit}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  batch_limit: Number(e.target.value) || 1,
                }))
              }
            />
          </label>
        </div>

        <button type="submit" className="admin-btn-primary" disabled={busy || running}>
          <Save size={16} />
          {busy ? "Saving…" : "Save auto-actions"}
        </button>
      </form>

      <section className="admin-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Broken / flagged videos</h2>
            <p className="mt-1 text-xs text-zinc-500">
              Inactive videos or those with a fail count. Reactivate restores published + active.
            </p>
          </div>
          <button
            type="button"
            className="admin-btn-secondary"
            disabled={busy || running}
            onClick={() => void load()}
          >
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>

        {broken.length === 0 ? (
          <p className="text-sm text-zinc-500">No broken or flagged videos right now.</p>
        ) : (
          <ul className="space-y-2">
            {broken.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-950/40 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-zinc-100">{row.title}</p>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    {row.is_active ? "active" : "hidden"} · {row.status} · fails{" "}
                    {row.link_check_fail_count}
                    {row.link_last_status ? ` · ${row.link_last_status}` : ""}
                    {" · "}
                    {formatWhen(row.link_last_checked_at)}
                  </p>
                </div>
                <button
                  type="button"
                  className="admin-btn-secondary"
                  disabled={busy || (row.is_active && row.status === "published")}
                  onClick={() => void reactivate(row)}
                >
                  <RotateCcw size={14} />
                  Reactivate
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
