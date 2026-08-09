import { createAdminDataClient } from "@/lib/supabase/server";
import { writeAdminLog } from "@/lib/auth/admin-log";
import {
  loadLinkHealthSettings,
  type LinkHealthAction,
  type LinkHealthSettings,
} from "@/lib/videos/linkHealthSettings";

export type LinkCheckVideo = {
  id: string;
  title: string;
  stream_url: string | null;
  embed_url: string | null;
  source_url: string | null;
  link_check_fail_count: number;
};

export type LinkCheckResult = {
  checked: number;
  healthy: number;
  failed: number;
  deactivated: number;
  unpublished: number;
  flagged: number;
  action: LinkHealthAction;
  autoActionsEnabled: boolean;
  errors: Array<{ id: string; title: string; reason: string }>;
  details: Array<{
    id: string;
    title: string;
    url: string | null;
    httpStatus: number | null;
    ok: boolean;
    actionApplied: "none" | "disable" | "unpublish" | "flag_only";
    reason: string | null;
  }>;
};

const REQUEST_TIMEOUT_MS = 12_000;

function pickCheckUrl(video: LinkCheckVideo): string | null {
  for (const candidate of [video.stream_url, video.embed_url, video.source_url]) {
    const value = (candidate ?? "").trim();
    if (!value) continue;
    try {
      const parsed = new URL(value);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") return value;
    } catch {
      // skip invalid
    }
  }
  return null;
}

async function probeUrl(url: string): Promise<{ ok: boolean; status: number | null; reason: string | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    let response = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent": "mmtele-link-check/1.0",
        accept: "*/*",
      },
    });

    if (response.status === 405 || response.status === 501 || response.status === 403) {
      response = await fetch(url, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: {
          "user-agent": "mmtele-link-check/1.0",
          accept: "*/*",
          range: "bytes=0-0",
        },
      });
    }

    const status = response.status;
    if (status === 404 || status === 410) {
      return { ok: false, status, reason: `HTTP ${status}` };
    }
    if (status === 403) {
      return { ok: false, status, reason: "HTTP 403" };
    }
    if (status >= 200 && status < 400) {
      return { ok: true, status, reason: null };
    }
    if (status === 416) {
      return { ok: true, status, reason: null };
    }
    return { ok: false, status, reason: `HTTP ${status}` };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.name === "AbortError"
          ? "Request timed out"
          : error.message
        : "Fetch failed";
    return { ok: false, status: null, reason: message };
  } finally {
    clearTimeout(timer);
  }
}

function shouldTriggerAction(
  hardFail: boolean,
  failCount: number,
  threshold: number,
): boolean {
  return hardFail || failCount >= threshold;
}

async function applyBrokenAction(options: {
  db: Awaited<ReturnType<typeof createAdminDataClient>>;
  video: LinkCheckVideo;
  settings: LinkHealthSettings;
  trigger: boolean;
  failCount: number;
  now: string;
  statusLabel: string;
  reason: string;
  httpStatus: number | null;
  url: string | null;
}): Promise<"none" | "disable" | "unpublish" | "flag_only"> {
  const { db, video, settings, trigger, failCount, now, statusLabel, reason, httpStatus, url } =
    options;

  const patch: Record<string, unknown> = {
    link_check_fail_count: failCount,
    link_last_checked_at: now,
    link_last_status: statusLabel,
    updated_at: now,
  };

  let actionApplied: "none" | "disable" | "unpublish" | "flag_only" = "none";

  if (trigger && settings.enabled) {
    if (settings.action === "flag_only") {
      actionApplied = "flag_only";
    } else if (settings.action === "unpublish") {
      patch.is_active = false;
      patch.status = "draft";
      actionApplied = "unpublish";
    } else {
      patch.is_active = false;
      actionApplied = "disable";
    }
  }

  const { error } = await db.from("videos").update(patch).eq("id", video.id);
  if (error) throw new Error(error.message);

  if (actionApplied !== "none") {
    await writeAdminLog({
      action:
        actionApplied === "unpublish"
          ? "video.link_unpublished"
          : actionApplied === "disable"
            ? "video.link_deactivated"
            : "video.link_flagged",
      details: {
        id: video.id,
        title: video.title,
        reason,
        httpStatus,
        url,
        failCount,
        action: actionApplied,
      },
    }).catch(() => undefined);
  }

  return actionApplied;
}

/**
 * Ping stream/embed/source URLs and apply configured auto-actions when links are broken.
 */
export async function runBrokenLinkCheck(options?: {
  limit?: number;
}): Promise<LinkCheckResult> {
  const db = await createAdminDataClient();
  const settings = await loadLinkHealthSettings(db);
  const limit = Math.min(
    Math.max(options?.limit ?? settings.batchLimit, 1),
    100,
  );

  const { data, error } = await db
    .from("videos")
    .select("id,title,stream_url,embed_url,source_url,link_check_fail_count")
    .eq("status", "published")
    .is("deleted_at", null)
    .eq("is_active", true)
    .order("link_last_checked_at", { ascending: true, nullsFirst: true })
    .limit(limit);

  if (error) {
    if (/is_active|link_check|link_last/i.test(error.message)) {
      throw new Error(
        `${error.message}. Apply supabase/migrations/019_telegram_logs_and_link_health.sql`,
      );
    }
    throw new Error(error.message);
  }

  const videos = (data ?? []) as LinkCheckVideo[];
  const result: LinkCheckResult = {
    checked: 0,
    healthy: 0,
    failed: 0,
    deactivated: 0,
    unpublished: 0,
    flagged: 0,
    action: settings.action,
    autoActionsEnabled: settings.enabled,
    errors: [],
    details: [],
  };

  for (const video of videos) {
    result.checked += 1;
    const url = pickCheckUrl(video);
    const now = new Date().toISOString();

    if (!url) {
      const failCount = (video.link_check_fail_count ?? 0) + 1;
      const trigger = shouldTriggerAction(false, failCount, settings.failThreshold);
      const actionApplied = await applyBrokenAction({
        db,
        video,
        settings,
        trigger,
        failCount,
        now,
        statusLabel: "NO_URL",
        reason: "No stream/embed/source URL",
        httpStatus: null,
        url: null,
      });

      result.failed += 1;
      if (actionApplied === "disable") result.deactivated += 1;
      if (actionApplied === "unpublish") {
        result.unpublished += 1;
        result.deactivated += 1;
      }
      if (actionApplied === "flag_only") result.flagged += 1;
      result.errors.push({
        id: video.id,
        title: video.title,
        reason: "No stream/embed/source URL",
      });
      result.details.push({
        id: video.id,
        title: video.title,
        url: null,
        httpStatus: null,
        ok: false,
        actionApplied,
        reason: "No URL",
      });
      continue;
    }

    const probe = await probeUrl(url);
    const hardFail = probe.status === 404 || probe.status === 403 || probe.status === 410;

    if (probe.ok) {
      await db
        .from("videos")
        .update({
          link_check_fail_count: 0,
          link_last_checked_at: now,
          link_last_status: String(probe.status ?? "OK"),
          updated_at: now,
        })
        .eq("id", video.id);
      result.healthy += 1;
      result.details.push({
        id: video.id,
        title: video.title,
        url,
        httpStatus: probe.status,
        ok: true,
        actionApplied: "none",
        reason: null,
      });
      continue;
    }

    const failCount = (video.link_check_fail_count ?? 0) + 1;
    const trigger = shouldTriggerAction(hardFail, failCount, settings.failThreshold);
    const reason = probe.reason || "Unreachable";
    const actionApplied = await applyBrokenAction({
      db,
      video,
      settings,
      trigger,
      failCount,
      now,
      statusLabel: reason,
      reason,
      httpStatus: probe.status,
      url,
    });

    result.failed += 1;
    if (actionApplied === "disable") result.deactivated += 1;
    if (actionApplied === "unpublish") {
      result.unpublished += 1;
      result.deactivated += 1;
    }
    if (actionApplied === "flag_only") result.flagged += 1;
    result.errors.push({ id: video.id, title: video.title, reason });
    result.details.push({
      id: video.id,
      title: video.title,
      url,
      httpStatus: probe.status,
      ok: false,
      actionApplied,
      reason,
    });
  }

  return result;
}

export type BrokenLinkRow = {
  id: string;
  title: string;
  status: string;
  is_active: boolean;
  link_check_fail_count: number;
  link_last_checked_at: string | null;
  link_last_status: string | null;
  stream_url: string | null;
  embed_url: string | null;
  source_url: string | null;
};

/** Videos hidden or flagged by link health (for admin list). */
export async function listBrokenLinkVideos(limit = 50): Promise<BrokenLinkRow[]> {
  const db = await createAdminDataClient();
  const { data, error } = await db
    .from("videos")
    .select(
      "id,title,status,is_active,link_check_fail_count,link_last_checked_at,link_last_status,stream_url,embed_url,source_url",
    )
    .is("deleted_at", null)
    .or("is_active.eq.false,link_check_fail_count.gte.1")
    .order("link_last_checked_at", { ascending: false, nullsFirst: false })
    .limit(Math.min(Math.max(limit, 1), 100));

  if (error) {
    if (/is_active|link_check|link_last/i.test(error.message)) {
      throw new Error(
        `${error.message}. Apply supabase/migrations/019_telegram_logs_and_link_health.sql`,
      );
    }
    throw new Error(error.message);
  }

  return (data ?? []) as BrokenLinkRow[];
}

export async function reactivateVideoLink(videoId: string): Promise<BrokenLinkRow> {
  const db = await createAdminDataClient();
  const now = new Date().toISOString();
  const { data, error } = await db
    .from("videos")
    .update({
      is_active: true,
      status: "published",
      link_check_fail_count: 0,
      link_last_status: "REACTIVATED",
      link_last_checked_at: now,
      updated_at: now,
    })
    .eq("id", videoId)
    .is("deleted_at", null)
    .select(
      "id,title,status,is_active,link_check_fail_count,link_last_checked_at,link_last_status,stream_url,embed_url,source_url",
    )
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) throw new Error("Video not found.");

  await writeAdminLog({
    action: "video.link_reactivated",
    details: { id: data.id, title: data.title },
  }).catch(() => undefined);

  return data as BrokenLinkRow;
}
