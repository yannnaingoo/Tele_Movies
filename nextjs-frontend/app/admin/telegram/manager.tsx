"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Plus, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useConfirmDialog } from "@/components/admin/ConfirmDialog";
import TelegramButtonsCard from "./buttons-card";
import TelegramLogsCard from "./logs-card";
import TelegramScheduleCard from "./schedule-card";
import TelegramScheduleHealthCard from "./schedule-health-card";

type CaptionStyle = "default" | "title_override" | "full_override";

type Channel = {
  id: string;
  name: string;
  channel_id: string;
  is_active: boolean;
  created_at: string;
  caption_override?: string | null;
  caption_style?: CaptionStyle | null;
};

type QueueVideo = {
  id: string;
  title: string;
  created_at: string | null;
  telegram_queue_position?: number | null;
};

type TelegramQueue = {
  configured: boolean;
  dailyCount: number;
  scheduleTimes?: string[];
  timezone?: string;
  nextScheduleSlot?: string | null;
  watchBaseUrl?: string | null;
  watchButtonsEnabled?: boolean;
  waitingCount: number;
  activeChannels?: Array<{ id: string; name: string; channel_id: string }>;
  nextVideos: QueueVideo[];
  lastRun: {
    action: string;
    created_at: string;
    posted?: number;
    failed?: number;
    sampleError?: string | null;
  } | null;
  connection?: {
    ok: boolean;
    botUsername: string | null;
    chatTitle: string | null;
    error: string | null;
    hint: string | null;
    discoveredChats?: Array<{ id: string; title: string | null; type: string | null }>;
    channelStatuses?: Array<{
      id: string;
      name: string;
      channel_id: string;
      ok: boolean;
      title?: string | null;
      error?: string | null;
    }>;
  };
};

export default function TelegramManager() {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [queue, setQueue] = useState<TelegramQueue | null>(null);
  const [queueVideos, setQueueVideos] = useState<QueueVideo[]>([]);
  const [search, setSearch] = useState("");
  const [searchHits, setSearchHits] = useState<QueueVideo[]>([]);
  const [name, setName] = useState("");
  const [channelId, setChannelId] = useState("");
  const [busy, setBusy] = useState(false);
  const [postBusy, setPostBusy] = useState(false);
  const [queueBusy, setQueueBusy] = useState(false);
  const [queueToolsOpen, setQueueToolsOpen] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editingChannelId, setEditingChannelId] = useState<string | null>(null);
  const [draftOverride, setDraftOverride] = useState("");
  const [draftStyle, setDraftStyle] = useState<CaptionStyle>("default");
  const { confirm, dialog } = useConfirmDialog();

  const loadChannels = async () => {
    const response = await fetch("/api/admin/telegram-channels");
    const data = await response.json();
    if (!response.ok || data.error) {
      setLoadError(typeof data.error === "string" ? data.error : "Failed to load channels.");
      setChannels([]);
      return;
    }
    setLoadError(null);
    setChannels(data.data ?? []);
  };

  const loadQueue = async () => {
    try {
      const [statusRes, listRes] = await Promise.all([
        fetch("/api/admin/telegram/post-now"),
        fetch("/api/admin/telegram/queue"),
      ]);
      const statusData = await statusRes.json();
      const listData = await listRes.json();
      if (statusRes.ok && !statusData.error) {
        setQueue(statusData.queue ?? statusData.config ?? null);
      }
      if (listRes.ok && !listData.error) {
        setQueueVideos(listData.videos ?? []);
        setQueue((previous) =>
          previous
            ? {
                ...previous,
                waitingCount: listData.waitingCount ?? previous.waitingCount,
                nextVideos: listData.videos ?? previous.nextVideos,
              }
            : previous,
        );
      }
    } catch {
      // non-blocking
    }
  };

  useEffect(() => {
    void loadChannels();
    void loadQueue();
  }, []);

  useEffect(() => {
    const q = search.trim();
    if (q.length < 2) {
      setSearchHits([]);
      return;
    }
    const handle = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/admin/telegram/queue?mode=search&q=${encodeURIComponent(q)}`,
        );
        const data = await response.json();
        if (response.ok) {
          setSearchHits(
            (data.data ?? []).map((row: { id: string; title: string; created_at?: string }) => ({
              id: row.id,
              title: row.title,
              created_at: row.created_at ?? null,
            })),
          );
        }
      } catch {
        setSearchHits([]);
      }
    }, 250);
    return () => window.clearTimeout(handle);
  }, [search]);

  const lastRunLabel = useMemo(() => {
    const run = queue?.lastRun;
    if (!run) return null;
    const when = new Date(run.created_at).toLocaleString();
    const kind =
      run.action === "telegram.manual_post_video"
        ? "Manual video"
        : run.action === "telegram.manual_post"
          ? "Manual"
          : "Cron";
    const counts =
      run.posted != null || run.failed != null
        ? ` · posted ${run.posted ?? 0}${run.failed ? `, failed ${run.failed}` : ""}`
        : "";
    return `${kind} ${when}${counts}`;
  }, [queue?.lastRun]);

  async function addChannel(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await fetch("/api/admin/telegram-channels", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, channel_id: channelId }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Could not add channel.");
        return;
      }
      toast.success(`Added “${name}”.`);
      setName("");
      setChannelId("");
      await loadChannels();
      await loadQueue();
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(channel: Channel) {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/telegram-channels", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: channel.id, is_active: !channel.is_active }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Toggle failed.");
        return;
      }
      toast.success(
        data.data?.is_active ? `“${channel.name}” activated.` : `“${channel.name}” deactivated.`,
      );
      await loadChannels();
      await loadQueue();
    } finally {
      setBusy(false);
    }
  }

  async function removeChannel(channel: Channel) {
    const ok = await confirm({
      title: "Delete channel?",
      description: `Remove “${channel.name}” (${channel.channel_id}) from the poster list?`,
      confirmLabel: "Delete",
    });
    if (!ok) return;

    setBusy(true);
    try {
      const response = await fetch(`/api/admin/telegram-channels?id=${channel.id}`, {
        method: "DELETE",
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Delete failed.");
        return;
      }
      toast.success(`Deleted “${channel.name}”.`);
      await loadChannels();
      await loadQueue();
    } finally {
      setBusy(false);
    }
  }

  function startEditCaption(channel: Channel) {
    setEditingChannelId(channel.id);
    setDraftOverride(channel.caption_override ?? "");
    setDraftStyle(channel.caption_style ?? "default");
  }

  async function saveCaption(channel: Channel) {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/telegram-channels", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: channel.id,
          caption_override: draftOverride,
          caption_style: draftStyle,
        }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Could not save caption.");
        return;
      }
      toast.success(`Caption settings saved for “${channel.name}”.`);
      setEditingChannelId(null);
      await loadChannels();
    } finally {
      setBusy(false);
    }
  }

  async function triggerPost() {
    const waiting = queue?.waitingCount ?? 0;
    const batch = queue?.dailyCount ?? 3;
    const activeCount = channels.filter((c) => c.is_active).length;
    const ok = await confirm({
      title: "Trigger multi-channel post?",
      description:
        waiting > 0
          ? `${waiting} video(s) waiting. Post up to ${batch} to ${activeCount} active channel(s).`
          : "No videos are waiting in the Telegram queue right now.",
      confirmLabel: "Post now",
      danger: false,
    });
    if (!ok) return;

    setPostBusy(true);
    try {
      const response = await fetch("/api/admin/telegram/post-now", { method: "POST" });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Telegram post failed.");
        await loadQueue();
        return;
      }
      if (data.queue) setQueue(data.queue);
      await loadQueue();

      const posted = data.posted ?? 0;
      const failed = data.failed ?? 0;
      const sampleError = Array.isArray(data.videos)
        ? (data.videos as Array<{ error?: string }>).find((v) => v.error)?.error
        : null;

      if (posted === 0 && failed === 0) {
        toast.message("No videos waiting for Telegram.");
      } else if (failed > 0 && posted === 0) {
        toast.error(sampleError ? `Telegram failed (${failed}): ${sampleError}` : `Failed ${failed}.`);
      } else {
        toast.success(
          `Posted ${posted} video(s) to ${data.channels ?? activeCount} channel(s)${
            failed ? `, ${failed} failed` : ""
          }.`,
        );
        if (sampleError) toast.message(sampleError);
      }
    } catch {
      toast.error("Telegram post request failed.");
    } finally {
      setPostBusy(false);
    }
  }

  async function queueAction(body: Record<string, unknown>) {
    setQueueBusy(true);
    try {
      const response = await fetch("/api/admin/telegram/queue", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Queue update failed.");
        return false;
      }
      setQueueVideos(data.videos ?? []);
      setQueue((previous) =>
        previous
          ? {
              ...previous,
              waitingCount: data.waitingCount ?? previous.waitingCount,
              nextVideos: data.videos ?? previous.nextVideos,
            }
          : previous,
      );
      return true;
    } catch {
      toast.error("Queue update failed.");
      return false;
    } finally {
      setQueueBusy(false);
    }
  }

  async function addToQueueTop(video: QueueVideo) {
    const ok = await queueAction({ action: "add", videoId: video.id });
    if (ok) {
      toast.success(`Pinned “${video.title}” to top of queue.`);
      setSearch("");
      setSearchHits([]);
    }
  }

  async function removeFromQueue(video: QueueVideo) {
    const ok = await confirm({
      title: "Remove from auto-post queue?",
      description: `“${video.title}” stays published but won’t be auto-posted until re-added or posted manually.`,
      confirmLabel: "Remove",
    });
    if (!ok) return;
    const done = await queueAction({ action: "remove", videoId: video.id });
    if (done) toast.success("Removed from queue.");
  }

  async function moveQueueItem(index: number, direction: -1 | 1) {
    const next = [...queueVideos];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    const tmp = next[index];
    next[index] = next[target];
    next[target] = tmp;
    setQueueVideos(next);
    await queueAction({ action: "reorder", videoIds: next.map((item) => item.id) });
  }

  async function postOneVideo(video: QueueVideo) {
    const ok = await confirm({
      title: "Post this video now?",
      description: `Broadcast “${video.title}” to all active Telegram channels immediately.`,
      confirmLabel: "Post now",
      danger: false,
    });
    if (!ok) return;
    setPostBusy(true);
    try {
      const response = await fetch("/api/telegram/post-now", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ videoId: video.id }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        toast.error(typeof data.error === "string" ? data.error : "Post failed.");
        return;
      }
      if ((data.posted ?? 0) > 0) toast.success("Posted to Telegram.");
      else toast.message(data.videos?.[0]?.error || "Nothing posted.");
      await loadQueue();
    } catch {
      toast.error("Post request failed.");
    } finally {
      setPostBusy(false);
    }
  }

  return (
    <div className="admin-page">
      {dialog}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="admin-page-intro">
          Manage Telegram channels and broadcast the daily video queue to every active channel with
          one bot token.
        </p>
        <button
          type="button"
          className="admin-btn-secondary"
          disabled={
            postBusy ||
            queue?.configured === false ||
            channels.filter((c) => c.is_active).length === 0
          }
          onClick={() => void triggerPost()}
        >
          <Send size={16} />
          {postBusy ? "Posting…" : "Trigger Daily Post Now"}
        </button>
      </div>

      <TelegramScheduleHealthCard />

      {queue && (
        <div className="admin-card space-y-3 !py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Daily queue</h2>
              <p className="mt-1 text-sm text-zinc-500">
                {queue.configured
                  ? `${queue.dailyCount} scheduled post(s)/day · ${queue.activeChannels?.length ?? 0} active channel(s)`
                  : "Set TELEGRAM_BOT_TOKEN in .env.local"}
              </p>
              {queue.configured && (queue.scheduleTimes?.length ?? 0) > 0 && (
                <p className="mt-1 text-xs text-zinc-500">
                  Schedule ({queue.timezone || "Asia/Yangon"}):{" "}
                  {(queue.scheduleTimes ?? []).join(", ")}
                  {queue.nextScheduleSlot ? ` · next ${queue.nextScheduleSlot}` : ""}
                </p>
              )}
              {queue.watchBaseUrl && (
                <p className="mt-1 text-xs text-zinc-500">
                  Watch buttons → {queue.watchBaseUrl}
                  {queue.watchBaseUrl.includes("example.com")
                    ? " (placeholder — set TELEGRAM_SITE_URL)"
                    : ""}
                </p>
              )}
            </div>
            <span className={queue.waitingCount > 0 ? "admin-badge-warn" : "admin-badge-muted"}>
              {queue.waitingCount} waiting
            </span>
          </div>

          {queue.connection && (
            <div
              className={`rounded-lg border px-3 py-2 text-sm ${
                queue.connection.ok
                  ? "border-emerald-900/60 bg-emerald-950/30 text-emerald-200"
                  : "border-rose-900/60 bg-rose-950/30 text-rose-200"
              }`}
            >
              {queue.connection.ok ? (
                <div className="space-y-1">
                  <p>
                    Connected as {queue.connection.botUsername ?? "bot"}
                    {queue.connection.chatTitle ? ` → ${queue.connection.chatTitle}` : ""}
                  </p>
                  {queue.connection.error && (
                    <p className="text-amber-200/90">{queue.connection.error}</p>
                  )}
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="font-medium">Telegram not ready</p>
                  {queue.connection.error && <p>{queue.connection.error}</p>}
                  {queue.connection.hint && (
                    <p className="text-zinc-400">{queue.connection.hint}</p>
                  )}
                </div>
              )}
              {queue.connection.channelStatuses && queue.connection.channelStatuses.length > 0 && (
                <ul className="mt-2 space-y-1 border-t border-white/10 pt-2 text-xs">
                  {queue.connection.channelStatuses.map((status) => (
                    <li key={status.id} className={status.ok ? "text-emerald-200/90" : "text-rose-200"}>
                      {status.ok ? "OK" : "FAIL"} · {status.name} ({status.channel_id})
                      {status.error ? ` — ${status.error}` : status.title ? ` — ${status.title}` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="space-y-2 border-t border-zinc-800 pt-3">
            <button
              type="button"
              className="flex w-full items-center justify-between gap-3 text-left"
              aria-expanded={queueToolsOpen}
              onClick={() => setQueueToolsOpen((open) => !open)}
            >
              <div>
                <p className="text-sm font-medium text-zinc-200">Queue management</p>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Add videos, reorder, or post one now
                  {queueVideos.length > 0 ? ` · ${queueVideos.length} in list` : ""}
                </p>
              </div>
              <ChevronDown
                size={18}
                className={`shrink-0 text-zinc-500 transition ${queueToolsOpen ? "rotate-180" : ""}`}
              />
            </button>

            {queueToolsOpen && (
              <div className="space-y-3 pt-1">
                <label className="admin-label">
                  <span>Add video to top of queue</span>
                  <input
                    className="admin-input"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search published videos…"
                  />
                </label>
                {searchHits.length > 0 && (
                  <ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-950/60 p-2 text-sm">
                    {searchHits.map((hit) => (
                      <li key={hit.id} className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-zinc-300">{hit.title}</span>
                        <button
                          type="button"
                          className="admin-btn-secondary !px-2 !py-1 text-xs"
                          disabled={queueBusy}
                          onClick={() => void addToQueueTop(hit)}
                        >
                          Add top
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                {queueVideos.length > 0 ? (
                  <ul className="space-y-2">
                    {queueVideos.map((video, index) => (
                      <li
                        key={video.id}
                        className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-800/80 bg-zinc-950/40 px-3 py-2"
                      >
                        <span className="w-6 shrink-0 text-xs text-zinc-600">{index + 1}.</span>
                        <span className="min-w-0 flex-1 truncate text-sm text-zinc-200">
                          {video.title}
                        </span>
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            className="admin-btn-secondary !px-2 !py-1"
                            disabled={queueBusy || index === 0}
                            onClick={() => void moveQueueItem(index, -1)}
                            aria-label="Move up"
                          >
                            <ArrowUp size={14} />
                          </button>
                          <button
                            type="button"
                            className="admin-btn-secondary !px-2 !py-1"
                            disabled={queueBusy || index >= queueVideos.length - 1}
                            onClick={() => void moveQueueItem(index, 1)}
                            aria-label="Move down"
                          >
                            <ArrowDown size={14} />
                          </button>
                          <button
                            type="button"
                            className="admin-btn-secondary !px-2 !py-1"
                            disabled={postBusy}
                            onClick={() => void postOneVideo(video)}
                          >
                            <Send size={14} />
                          </button>
                          <button
                            type="button"
                            className="admin-btn-danger !px-2 !py-1"
                            disabled={queueBusy}
                            onClick={() => void removeFromQueue(video)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-zinc-500">No videos waiting in the auto-post queue.</p>
                )}

                {lastRunLabel && (
                  <p className="text-xs text-zinc-500">
                    Last run: {lastRunLabel}
                    {queue.lastRun?.sampleError ? (
                      <span className="block text-rose-400/90">
                        Error: {queue.lastRun.sampleError}
                      </span>
                    ) : null}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <TelegramScheduleCard onSaved={() => void loadQueue()} />

      <TelegramLogsCard />

      <TelegramButtonsCard />

      <form onSubmit={addChannel} className="admin-card grid gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-zinc-100">Add Telegram channel</h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="admin-label">
            <span>Channel name</span>
            <input
              className="admin-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="18 Plus Of Asia"
              required
            />
          </label>
          <label className="admin-label">
            <span>Channel ID / @username</span>
            <input
              className="admin-input"
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
              placeholder="-1001268477470 or @channel"
              required
            />
          </label>
        </div>
        <div className="flex justify-end">
          <button type="submit" className="admin-btn-primary" disabled={busy}>
            <Plus size={16} />
            Add channel
          </button>
        </div>
      </form>

      <section className="space-y-2">
        <div>
          <h2 className="text-sm font-semibold text-zinc-200">Saved channels</h2>
          <p className="mt-1 text-xs text-zinc-500">
            Optional per-channel caption override — different title or full caption per channel.
            Leave style on Default to use the shared title pool.
          </p>
        </div>
        {loadError && <p className="admin-status text-rose-300">{loadError}</p>}
        {channels.length === 0 && !loadError ? (
          <p className="admin-empty">No channels yet. Add one above.</p>
        ) : (
          channels.map((channel) => {
            const editing = editingChannelId === channel.id;
            const style = channel.caption_style ?? "default";
            const hasOverride = Boolean((channel.caption_override || "").trim());
            return (
              <article key={channel.id} className="admin-card space-y-3 !py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="font-medium text-zinc-100">{channel.name}</h3>
                    <p className="truncate text-sm text-zinc-500">
                      <code className="text-zinc-400">{channel.channel_id}</code>
                      {hasOverride && style !== "default" ? (
                        <span className="ml-2 text-amber-300/90">
                          · {style === "full_override" ? "full caption" : "title"} override
                        </span>
                      ) : (
                        <span className="ml-2 text-zinc-600">· shared caption</span>
                      )}
                    </p>
                  </div>
                  <label className="admin-check">
                    <input
                      type="checkbox"
                      checked={channel.is_active}
                      disabled={busy}
                      onChange={() => void toggleActive(channel)}
                    />
                    {channel.is_active ? "Active" : "Inactive"}
                  </label>
                  <button
                    type="button"
                    className="admin-btn-secondary"
                    disabled={busy}
                    onClick={() =>
                      editing ? setEditingChannelId(null) : startEditCaption(channel)
                    }
                  >
                    {editing ? "Close" : "Caption"}
                  </button>
                  <button
                    type="button"
                    className="admin-btn-danger"
                    disabled={busy}
                    onClick={() => void removeChannel(channel)}
                  >
                    <Trash2 size={16} />
                    Delete
                  </button>
                </div>

                {editing && (
                  <div className="space-y-3 border-t border-zinc-800 pt-3">
                    <label className="admin-label">
                      <span>Caption style</span>
                      <select
                        className="admin-input"
                        value={draftStyle}
                        onChange={(e) => setDraftStyle(e.target.value as CaptionStyle)}
                      >
                        <option value="default">Default — shared title pool / AI</option>
                        <option value="title_override">
                          Title override — replace 🎬 title line only
                        </option>
                        <option value="full_override">
                          Full caption override — replace entire caption text
                        </option>
                      </select>
                    </label>
                    <label className="admin-label">
                      <span>
                        {draftStyle === "full_override"
                          ? "Full caption text"
                          : "Burmese title override"}
                      </span>
                      <textarea
                        className="admin-input min-h-[5rem]"
                        value={draftOverride}
                        onChange={(e) => setDraftOverride(e.target.value)}
                        placeholder={
                          draftStyle === "default"
                            ? "Unused while style is Default"
                            : draftStyle === "full_override"
                              ? "Full caption shown on Telegram for this channel…"
                              : "Burmese title for this channel only…"
                        }
                        disabled={draftStyle === "default"}
                      />
                    </label>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        className="admin-btn-secondary"
                        disabled={busy}
                        onClick={() => setEditingChannelId(null)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="admin-btn-primary"
                        disabled={busy}
                        onClick={() => void saveCaption(channel)}
                      >
                        Save caption
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
