"use client";

import { FormEvent, useEffect, useState } from "react";
import { Clock, Plus, RefreshCw, Save, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useConfirmDialog } from "@/components/admin/ConfirmDialog";

type Props = {
  onSaved?: () => void;
};

function formatSlotLabel(time: string, index: number): string {
  const [h, m] = time.split(":").map(Number);
  const date = new Date();
  date.setHours(h, m, 0, 0);
  const pretty = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return `Video ${index + 1} · ${pretty}`;
}

export default function TelegramScheduleCard({ onSaved }: Props) {
  const [times, setTimes] = useState<string[]>(["15:30"]);
  const [newTime, setNewTime] = useState("13:00");
  const [timezone, setTimezone] = useState("Asia/Yangon");
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [doneToday, setDoneToday] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [postingSlot, setPostingSlot] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { confirm, dialog } = useConfirmDialog();

  const load = async () => {
    const response = await fetch("/api/admin/telegram/settings");
    const data = await response.json();
    if (!response.ok || data.error) {
      setLoadError(typeof data.error === "string" ? data.error : "Failed to load schedule.");
      return;
    }
    setLoadError(null);
    setTimes(data.settings?.schedule_times ?? ["15:30"]);
    setTimezone(data.settings?.timezone ?? "Asia/Yangon");
    setUpdatedAt(data.settings?.updated_at ?? null);
    const state = data.settings?.schedule_state;
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: data.settings?.timezone || "Asia/Yangon",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    if (state?.date === today && Array.isArray(state?.slots)) {
      setDoneToday(new Set(state.slots.filter((s: unknown): s is string => typeof s === "string")));
    } else {
      setDoneToday(new Set());
    }
  };

  useEffect(() => {
    void load();
  }, []);

  function addTime() {
    if (!/^\d{2}:\d{2}$/.test(newTime)) {
      toast.error("Use HH:MM (24-hour).");
      return;
    }
    if (times.includes(newTime)) {
      toast.message("That time is already scheduled.");
      return;
    }
    if (times.length >= 20) {
      toast.error("Maximum 20 post times per day.");
      return;
    }
    setTimes([...times, newTime].sort());
  }

  function removeTime(time: string) {
    if (times.length <= 1) {
      toast.error("Keep at least one post time.");
      return;
    }
    setTimes(times.filter((t) => t !== time));
  }

  async function postSlotNow(time: string, index: number) {
    const ok = await confirm({
      title: `Post Video ${index + 1} now?`,
      description: `Broadcast the next queued video now for the ${time} slot to every active channel. This marks today’s ${time} slot as done so cron won’t post it again.`,
      confirmLabel: "Post now",
      danger: false,
    });
    if (!ok) return;

    setPostingSlot(time);
    try {
      const response = await fetch("/api/admin/telegram/post-now", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scheduleSlot: time }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Post failed.");
        return;
      }
      if ((data.posted ?? 0) > 0) {
        toast.success(
          `Posted ${data.posted} video(s) for ${time}` +
            (data.videos?.[0]?.title ? `: ${data.videos[0].title}` : ""),
        );
      } else {
        toast.message(data.videos?.[0]?.error || "Nothing to post — queue may be empty.");
      }
      setDoneToday((prev) => new Set([...prev, time]));
      onSaved?.();
      await load();
    } catch {
      toast.error("Post request failed.");
    } finally {
      setPostingSlot(null);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await fetch("/api/admin/telegram/settings", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ schedule_times: times }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Could not save schedule.");
        return;
      }
      const savedTimes = data.settings?.schedule_times ?? times;
      setTimes(savedTimes);
      setUpdatedAt(data.settings?.updated_at ?? new Date().toISOString());
      toast.success(
        `Daily setup saved — ${savedTimes.length} time(s) will repeat every day automatically.`,
      );
      onSaved?.();
    } catch {
      toast.error("Could not save schedule.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-card space-y-4">
      {dialog}
      <div className="flex items-start gap-3">
        <div className="mt-0.5 rounded-lg border border-zinc-800 bg-zinc-900/60 p-2 text-amber-300">
          <Clock size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-zinc-100">Post schedule</h2>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-900/60 bg-emerald-950/40 px-2 py-0.5 text-[11px] font-medium text-emerald-200">
              <RefreshCw size={11} />
              Repeats every day
            </span>
          </div>
          <p className="mt-1 text-sm text-zinc-500">
            Save once — these times run automatically every day ({timezone}). Each slot posts{" "}
            <span className="text-zinc-300">1 video</span> to every active channel. Use{" "}
            <span className="text-zinc-300">Post now</span> to fire a slot early.
          </p>
          {updatedAt && (
            <p className="mt-1 text-xs text-zinc-600">
              Active daily setup · last saved {new Date(updatedAt).toLocaleString()}
            </p>
          )}
        </div>
      </div>

      {loadError && (
        <p className="rounded-lg border border-amber-900/50 bg-amber-950/30 px-3 py-2 text-sm text-amber-100">
          {loadError}
        </p>
      )}

      <form className="space-y-4" onSubmit={(e) => void save(e)}>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="admin-label !mb-0">
              <span>Daily post times</span>
            </p>
            <span className="text-xs text-zinc-500">{times.length} video(s) every day</span>
          </div>
          <ul className="space-y-2">
            {times.map((time, index) => {
              const posted = doneToday.has(time);
              const posting = postingSlot === time;
              return (
                <li
                  key={time}
                  className="flex items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-950/50 px-3 py-2 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-zinc-100">{formatSlotLabel(time, index)}</p>
                    <p className="text-xs text-zinc-500 tabular-nums">
                      {time} · 1 video → all channels · daily
                      {posted ? " · posted today" : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      className="admin-btn-secondary !px-2 !py-1.5"
                      disabled={busy || posting || postingSlot != null}
                      onClick={() => void postSlotNow(time, index)}
                      title={posted ? "Post another video for this slot now" : "Post this slot now"}
                    >
                      <Send size={14} />
                      <span className="hidden sm:inline">{posting ? "Posting…" : "Post now"}</span>
                    </button>
                    <button
                      type="button"
                      className="admin-icon-btn text-rose-300"
                      disabled={busy || posting || times.length <= 1}
                      onClick={() => removeTime(time)}
                      aria-label={`Remove ${time}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="flex flex-wrap items-end gap-2">
            <label className="admin-label !mb-0">
              <span className="sr-only">New time</span>
              <input
                className="admin-input w-32"
                type="time"
                value={newTime}
                onChange={(e) => setNewTime(e.target.value)}
              />
            </label>
            <button type="button" className="admin-btn-secondary" onClick={addTime} disabled={busy}>
              <Plus size={16} />
              Add time
            </button>
          </div>
        </div>

        <button type="submit" className="admin-btn-primary" disabled={busy || postingSlot != null}>
          <Save size={16} />
          {busy ? "Saving…" : "Save as daily setup"}
        </button>
      </form>
    </div>
  );
}
