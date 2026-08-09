"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";

type SlotStatus = {
  time: string;
  status: "done" | "due" | "upcoming" | "missed";
};

type Health = {
  level: "healthy" | "warning" | "critical" | "unknown";
  statusLabel: string;
  warnings: string[];
  timezone: string;
  yangonNow: { date: string; time: string };
  slotsToday: SlotStatus[];
  completedToday: string[];
  remainingToday: string[];
  nextSlot: string | null;
  dueSlot: string | null;
  cron: {
    lastHitAt: string | null;
    lastOutcome: "posted" | "skipped" | "error" | null;
    lastSkippedReason: string | null;
    lastError: string | null;
    lastPosted: number;
    lastFailed: number;
    lastScheduleSlot: string | null;
    hitCountToday: number;
  };
  cronSecretConfigured: boolean;
  botConfigured: boolean;
  minutesSinceLastHit: number | null;
  expectedCron: string;
  waitingCount: number | null;
};

const LEVEL_STYLES: Record<
  Health["level"],
  { badge: string; border: string; icon: typeof CheckCircle2 }
> = {
  healthy: {
    badge: "border-emerald-900/60 bg-emerald-950/40 text-emerald-200",
    border: "border-emerald-900/40",
    icon: CheckCircle2,
  },
  warning: {
    badge: "border-amber-900/60 bg-amber-950/40 text-amber-200",
    border: "border-amber-900/40",
    icon: AlertTriangle,
  },
  critical: {
    badge: "border-rose-900/60 bg-rose-950/40 text-rose-200",
    border: "border-rose-900/40",
    icon: AlertTriangle,
  },
  unknown: {
    badge: "border-zinc-700 bg-zinc-900/60 text-zinc-300",
    border: "border-zinc-800",
    icon: Activity,
  },
};

function slotBadge(status: SlotStatus["status"]): string {
  switch (status) {
    case "done":
      return "border-emerald-900/50 bg-emerald-950/40 text-emerald-200";
    case "due":
      return "border-sky-900/50 bg-sky-950/40 text-sky-200";
    case "missed":
      return "border-rose-900/50 bg-rose-950/40 text-rose-200";
    default:
      return "border-zinc-700 bg-zinc-950/50 text-zinc-400";
  }
}

function formatWhen(iso: string | null): string {
  if (!iso) return "Never";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export default function TelegramScheduleHealthCard() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/telegram/schedule-health");
      const data = await response.json();
      if (!response.ok || data.error) {
        setError(typeof data.error === "string" ? data.error : "Failed to load schedule health.");
        setHealth(null);
        return;
      }
      setError(null);
      setHealth(data.health ?? null);
    } catch {
      setError("Failed to load schedule health.");
      setHealth(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(id);
  }, [load]);

  const level = health?.level ?? "unknown";
  const styles = LEVEL_STYLES[level];
  const StatusIcon = styles.icon;

  return (
    <section className={`admin-card space-y-4 border ${styles.border}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 rounded-lg border border-zinc-800 bg-zinc-900/60 p-2 text-sky-300">
            <Activity size={18} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-zinc-100">Schedule health</h2>
              {health && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${styles.badge}`}
                >
                  <StatusIcon size={12} />
                  {health.statusLabel}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Cron heartbeat, next slot, and today&apos;s Yangon schedule status. Auto-refreshes
              every minute.
            </p>
          </div>
        </div>
        <button
          type="button"
          className="admin-btn-secondary"
          disabled={loading}
          onClick={() => void load()}
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : undefined} />
          Refresh
        </button>
      </div>

      {error && (
        <p className="rounded-lg border border-amber-900/50 bg-amber-950/30 px-3 py-2 text-sm text-amber-100">
          {error}
        </p>
      )}

      {health && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 px-3 py-3">
              <p className="text-[11px] uppercase tracking-wide text-zinc-500">Yangon now</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-zinc-100">
                {health.yangonNow.time}
              </p>
              <p className="mt-1 text-xs text-zinc-500">{health.yangonNow.date}</p>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 px-3 py-3">
              <p className="text-[11px] uppercase tracking-wide text-zinc-500">Next / due slot</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-zinc-100">
                {health.dueSlot || health.nextSlot || "—"}
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                {health.dueSlot ? "Due now" : "Upcoming"} · cron {health.expectedCron}
              </p>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 px-3 py-3">
              <p className="text-[11px] uppercase tracking-wide text-zinc-500">Last cron hit</p>
              <p className="mt-1 text-sm font-semibold text-zinc-100">
                {formatWhen(health.cron.lastHitAt)}
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                {health.minutesSinceLastHit == null
                  ? "No heartbeat yet"
                  : `${health.minutesSinceLastHit}m ago`}
                {health.cron.lastOutcome ? ` · ${health.cron.lastOutcome}` : ""}
                {health.cron.hitCountToday ? ` · ${health.cron.hitCountToday} hits today` : ""}
              </p>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 px-3 py-3">
              <p className="text-[11px] uppercase tracking-wide text-zinc-500">Queue / config</p>
              <p className="mt-1 text-lg font-semibold text-zinc-100">
                {health.waitingCount == null ? "—" : health.waitingCount} waiting
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Bot {health.botConfigured ? "OK" : "missing"} · CRON_SECRET{" "}
                {health.cronSecretConfigured ? "OK" : "missing"}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
              Today&apos;s slots ({health.timezone})
            </p>
            <div className="flex flex-wrap gap-2">
              {health.slotsToday.map((slot) => (
                <span
                  key={slot.time}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums ${slotBadge(slot.status)}`}
                  title={slot.status}
                >
                  {slot.time}
                  <span className="ml-1.5 opacity-70">{slot.status}</span>
                </span>
              ))}
              {health.slotsToday.length === 0 && (
                <span className="text-sm text-zinc-500">No schedule times configured.</span>
              )}
            </div>
          </div>

          {(health.cron.lastSkippedReason ||
            health.cron.lastError ||
            health.cron.lastScheduleSlot ||
            health.warnings.length > 0) && (
            <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950/40 px-3 py-3 text-sm">
              {health.cron.lastScheduleSlot && (
                <p className="text-zinc-400">
                  Last slot touched:{" "}
                  <span className="text-zinc-200">{health.cron.lastScheduleSlot}</span>
                  {health.cron.lastPosted || health.cron.lastFailed
                    ? ` · posted ${health.cron.lastPosted}, failed ${health.cron.lastFailed}`
                    : ""}
                </p>
              )}
              {health.cron.lastSkippedReason && (
                <p className="text-zinc-400">
                  Last skip: <span className="text-zinc-200">{health.cron.lastSkippedReason}</span>
                </p>
              )}
              {health.cron.lastError && (
                <p className="text-rose-300">Last error: {health.cron.lastError}</p>
              )}
              {health.warnings.map((warning) => (
                <p key={warning} className="text-amber-200/90">
                  {warning}
                </p>
              ))}
            </div>
          )}
        </>
      )}

      {!health && !error && loading && (
        <p className="text-sm text-zinc-500">Loading schedule health…</p>
      )}
    </section>
  );
}
