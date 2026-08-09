import { createAdminDataClient } from "@/lib/supabase/server";
import { localizeCaptionForTelegram, type LocalizedCaption } from "@/lib/telegram/burmeseCaption";
import { getRandomOrPinnedTitle } from "@/lib/telegram/titles";
import {
  buildPostKeyboard,
  buildSimpleTelegramCaption,
  buildFullOverrideCaption,
  DEFAULT_TELEGRAM_BUTTONS,
  type TelegramButtonConfig,
  type TelegramCategory,
} from "@/lib/telegram/postLayouts";
import {
  writeTelegramLogsFromChannelResults,
  type TelegramLogSource,
} from "@/lib/telegram/logs";
import {
  envDailyLimitFallback,
  findDueScheduleSlot,
  getYangonNow,
  loadTelegramPostSettings,
  markScheduleSlotDone,
  normalizeScheduleTime,
  TELEGRAM_TIMEZONE,
  type TelegramPostScheduleSettings,
} from "@/lib/telegram/postSettings";

export type TelegramCaptionStyle = "default" | "title_override" | "full_override";

export type TelegramChannel = {
  id: string;
  name: string;
  channel_id: string;
  is_active: boolean;
  created_at?: string;
  caption_override?: string | null;
  caption_style?: TelegramCaptionStyle | null;
};

export type ChannelPostResult = {
  channelDbId: string;
  name: string;
  channelId: string;
  ok: boolean;
  messageId?: number;
  error?: string;
};

export type TelegramPostResult = {
  posted: number;
  skipped: number;
  failed: number;
  channels: number;
  videos: Array<{
    id: string;
    title: string;
    messageId?: number;
    error?: string;
    channelResults?: ChannelPostResult[];
  }>;
};

export type TelegramQueueStatus = {
  configured: boolean;
  dailyCount: number;
  scheduleTimes: string[];
  timezone: string;
  nextScheduleSlot: string | null;
  siteUrl: string;
  watchBaseUrl: string | null;
  watchButtonsEnabled: boolean;
  channelId: string | null;
  activeChannels: Array<{ id: string; name: string; channel_id: string }>;
  waitingCount: number;
  nextVideos: Array<{
    id: string;
    title: string;
    created_at: string | null;
    telegram_queue_position?: number | null;
  }>;
  lastRun: {
    action: string;
    created_at: string;
    posted?: number;
    failed?: number;
    sampleError?: string | null;
  } | null;
  connection: {
    ok: boolean;
    botUsername: string | null;
    botId: number | null;
    chatTitle: string | null;
    chatType: string | null;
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

type PendingVideo = {
  id: string;
  title: string;
  description?: string | null;
  thumbnail_url?: string | null;
  categories: TelegramCategory[];
};

const INTER_POST_DELAY_MS = 900;
const INTER_CHANNEL_DELAY_MS = 400;

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
}

/** Public HTTPS base used for Telegram Watch buttons (must not be localhost). */
function telegramWatchBaseUrl(): string {
  const raw = (process.env.TELEGRAM_SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || "")
    .trim()
    .replace(/\/$/, "");
  return raw;
}

function isTelegramSafeWatchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "localhost" || host === "127.0.0.1" || host === "::1") return false;
    if (host.endsWith(".local") || host.endsWith(".internal")) return false;
    if (/^(10\.|192\.168\.|169\.254\.)/.test(host)) return false;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

function nextUpcomingSlot(settings: TelegramPostScheduleSettings): string | null {
  const times = settings.scheduleTimes;
  if (times.length === 0) return null;
  const due = findDueScheduleSlot(times, settings.scheduleState);
  if (due) return due.slot;
  const yangon = getYangonNow();
  const done =
    settings.scheduleState.date === yangon.date
      ? new Set(settings.scheduleState.slots)
      : new Set<string>();
  const remaining = times.filter((t) => !done.has(t));
  if (remaining.length === 0) return times[0] ?? null;
  const nowMins = yangon.totalMinutes;
  for (const t of remaining) {
    const [h, m] = t.split(":").map(Number);
    if (h * 60 + m >= nowMins) return t;
  }
  return remaining[0] ?? null;
}

function botTokenConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim());
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function buildCaptionAndKeyboard(
  video: PendingVideo,
  buttonConfig: {
    buttons: TelegramButtonConfig[];
    includeCategoryButtons: boolean;
  },
  localized?: LocalizedCaption,
  channel?: TelegramChannel,
): Promise<{
  caption: string;
  parseMode: "HTML";
  replyMarkup: ReturnType<typeof buildPostKeyboard>;
  layoutStyle: string;
  captionSource: LocalizedCaption["source"];
}> {
  const captionText =
    localized ??
    (await localizeCaptionForTelegram({
      title: video.title,
      description: video.description,
      categoryNames: video.categories.map((c) => c.name),
    }));

  const override = (channel?.caption_override || "").trim();
  const style = channel?.caption_style || "default";

  let layout;
  let captionSource: LocalizedCaption["source"] = captionText.source;

  if (override && style === "full_override") {
    layout = buildFullOverrideCaption(override);
    captionSource = "fallback";
  } else if (override && style === "title_override") {
    layout = buildSimpleTelegramCaption({
      id: video.id,
      title: override,
      originalTitle: video.title,
      description: "",
      categories: video.categories,
    });
    captionSource = "fallback";
  } else {
    layout = buildSimpleTelegramCaption({
      id: video.id,
      title: captionText.title,
      originalTitle: video.title,
      description: captionText.blurb,
      categories: video.categories,
    });
  }

  const base = telegramWatchBaseUrl();
  const replyMarkup = base
    ? buildPostKeyboard({
        baseUrl: base,
        videoId: video.id,
        title: video.title,
        categories: video.categories,
        buttons: buttonConfig.buttons,
        includeCategoryButtons: buttonConfig.includeCategoryButtons,
      })
    : undefined;

  return {
    caption: layout.caption,
    parseMode: layout.parseMode,
    replyMarkup,
    layoutStyle: layout.style,
    captionSource,
  };
}

function refererFor(imageUrl: URL): string {
  const host = imageUrl.hostname.toLowerCase();
  if (host === "cdn.slotsgui.de" || host.endsWith(".slotsgui.de") || host.includes("slotsgui")) {
    return "https://mmallcar.com/";
  }
  if (host.endsWith("yametsanda.com") || host.includes("yametsanda")) {
    return "https://yametsanda.com/";
  }
  if (host.endsWith("mmallcar.com") || host.includes("mmallcar")) {
    return "https://mmallcar.com/";
  }
  return `${imageUrl.protocol}//${imageUrl.host}/`;
}

async function telegramApiJson(method: string, payload: Record<string, unknown>) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not configured.");

  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  const data = (await response.json()) as {
    ok?: boolean;
    description?: string;
    result?: { message_id?: number; id?: number; username?: string; title?: string; type?: string };
  };
  if (!response.ok || !data.ok) {
    throw new Error(data.description || `Telegram ${method} failed (${response.status})`);
  }
  return data.result;
}

async function telegramApiForm(method: string, form: FormData) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not configured.");

  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    body: form,
    cache: "no-store",
  });
  const data = (await response.json()) as {
    ok?: boolean;
    description?: string;
    result?: { message_id?: number };
  };
  if (!response.ok || !data.ok) {
    throw new Error(data.description || `Telegram ${method} failed (${response.status})`);
  }
  return data.result;
}

async function fetchThumbnailBytes(
  thumbnailUrl: string,
): Promise<{ bytes: ArrayBuffer; contentType: string; filename: string } | null> {
  let target: URL;
  try {
    target = new URL(thumbnailUrl);
  } catch {
    return null;
  }
  if (!["http:", "https:"].includes(target.protocol)) return null;

  const referer = refererFor(target);
  try {
    const upstream = await fetch(target.toString(), {
      method: "GET",
      redirect: "follow",
      cache: "no-store",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
        Referer: referer,
        Origin: new URL(referer).origin,
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (!upstream.ok) return null;

    const contentType = (upstream.headers.get("content-type") || "image/jpeg").split(";")[0].trim();
    if (!contentType.toLowerCase().startsWith("image/")) return null;

    const arrayBuffer = await upstream.arrayBuffer();
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > 10 * 1024 * 1024) return null;

    const ext =
      contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
    return { bytes: arrayBuffer, contentType, filename: `thumb.${ext}` };
  } catch {
    return null;
  }
}

/** Load active channels from DB; fall back to TELEGRAM_CHANNEL_ID env if table empty/missing. */
export async function loadActiveTelegramChannels(
  db?: Awaited<ReturnType<typeof createAdminDataClient>>,
): Promise<TelegramChannel[]> {
  const client = db ?? (await createAdminDataClient());
  let { data, error } = await client
    .from("telegram_channels")
    .select("id,name,channel_id,is_active,created_at,caption_override,caption_style")
    .eq("is_active", true)
    .order("created_at", { ascending: true });

  // Fallback before migration 025.
  if (error && /caption_override|caption_style|column/i.test(error.message)) {
    const retry = await client
      .from("telegram_channels")
      .select("id,name,channel_id,is_active,created_at")
      .eq("is_active", true)
      .order("created_at", { ascending: true });
    data = (retry.data ?? []).map((row) => ({
      ...row,
      caption_override: null,
      caption_style: "default" as const,
    }));
    error = retry.error;
  }

  if (!error && data && data.length > 0) {
    return data.map((row) => ({
      ...(row as TelegramChannel),
      caption_style: normalizeCaptionStyle((row as TelegramChannel).caption_style),
      caption_override: (row as TelegramChannel).caption_override ?? null,
    }));
  }

  if (error && !/telegram_channels|schema cache|relation/i.test(error.message)) {
    throw new Error(error.message);
  }

  const envChannel = process.env.TELEGRAM_CHANNEL_ID?.trim();
  if (envChannel) {
    return [
      {
        id: "env",
        name: "Env channel",
        channel_id: envChannel,
        is_active: true,
        caption_override: null,
        caption_style: "default",
      },
    ];
  }

  return [];
}

function normalizeCaptionStyle(raw: unknown): TelegramCaptionStyle {
  if (raw === "title_override" || raw === "full_override") return raw;
  return "default";
}

export async function loadTelegramButtonConfig(
  db?: Awaited<ReturnType<typeof createAdminDataClient>>,
): Promise<{ buttons: TelegramButtonConfig[]; includeCategoryButtons: boolean }> {
  const client = db ?? (await createAdminDataClient());

  const [buttonsRes, settingsRes] = await Promise.all([
    client
      .from("telegram_post_buttons")
      .select("id,label,url_template,is_enabled,sort_order")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    client
      .from("telegram_post_settings")
      .select("include_category_buttons")
      .eq("id", 1)
      .maybeSingle(),
  ]);

  if (buttonsRes.error) {
    if (/telegram_post_buttons|schema cache|relation/i.test(buttonsRes.error.message)) {
      return {
        buttons: DEFAULT_TELEGRAM_BUTTONS,
        includeCategoryButtons: true,
      };
    }
    throw new Error(buttonsRes.error.message);
  }

  const buttons = (buttonsRes.data ?? []) as TelegramButtonConfig[];
  return {
    buttons: buttons.length > 0 ? buttons : DEFAULT_TELEGRAM_BUTTONS,
    includeCategoryButtons: settingsRes.data?.include_category_buttons ?? true,
  };
}

async function postVideoToChannel(
  video: PendingVideo,
  channel: TelegramChannel,
  cachedImage: { bytes: ArrayBuffer; contentType: string; filename: string } | null | undefined,
  buttonConfig: {
    buttons: TelegramButtonConfig[];
    includeCategoryButtons: boolean;
  },
  localized: LocalizedCaption,
): Promise<{ messageId: number; layoutStyle: string }> {
  const channelId = channel.channel_id;
  const { caption, parseMode, replyMarkup, layoutStyle } = await buildCaptionAndKeyboard(
    video,
    buttonConfig,
    localized,
    channel,
  );

  const baseJson: Record<string, unknown> = {
    chat_id: channelId,
    parse_mode: parseMode,
  };
  if (replyMarkup) {
    baseJson.reply_markup = replyMarkup;
  }

  if (video.thumbnail_url) {
    try {
      const result = await telegramApiJson("sendPhoto", {
        ...baseJson,
        photo: video.thumbnail_url,
        caption,
      });
      return { messageId: result?.message_id ?? 0, layoutStyle };
    } catch (error) {
      console.warn("[telegram] sendPhoto(URL) failed, trying multipart upload", {
        id: video.id,
        channelId,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    const image = cachedImage ?? (await fetchThumbnailBytes(video.thumbnail_url));
    if (image) {
      try {
        const form = new FormData();
        form.append("chat_id", channelId);
        form.append("caption", caption);
        form.append("parse_mode", parseMode);
        if (replyMarkup) {
          form.append("reply_markup", JSON.stringify(replyMarkup));
        }
        form.append(
          "photo",
          new Blob([image.bytes], { type: image.contentType }),
          image.filename,
        );
        const result = await telegramApiForm("sendPhoto", form);
        return { messageId: result?.message_id ?? 0, layoutStyle };
      } catch (error) {
        console.warn("[telegram] sendPhoto(upload) failed, falling back to sendMessage", {
          id: video.id,
          channelId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  const result = await telegramApiJson("sendMessage", {
    ...baseJson,
    text: caption,
    disable_web_page_preview: false,
  });
  return { messageId: result?.message_id ?? 0, layoutStyle };
}

async function broadcastVideoToChannels(
  video: PendingVideo,
  channels: TelegramChannel[],
  buttonConfig: {
    buttons: TelegramButtonConfig[];
    includeCategoryButtons: boolean;
  },
  db?: Awaited<ReturnType<typeof createAdminDataClient>>,
): Promise<{ ok: boolean; messageId?: number; channelResults: ChannelPostResult[] }> {
  let cachedImage: { bytes: ArrayBuffer; contentType: string; filename: string } | null | undefined;
  if (video.thumbnail_url) {
    cachedImage = await fetchThumbnailBytes(video.thumbnail_url);
  }

  // Prefer a managed Burmese title from the admin pool; fall back to AI localization.
  let localized: LocalizedCaption;
  try {
    const client = db ?? (await createAdminDataClient());
    const claimed = await getRandomOrPinnedTitle(client);
    if (claimed?.title) {
      localized = {
        title: claimed.title,
        blurb: "",
        source: "fallback",
      };
      console.info("[telegram] using managed title", { titleId: claimed.id, videoId: video.id });
    } else {
      localized = await localizeCaptionForTelegram({
        title: video.title,
        description: video.description,
        categoryNames: video.categories.map((c) => c.name),
      });
    }
  } catch (error) {
    console.warn("[telegram] title pool unavailable, using AI localization", error);
    localized = await localizeCaptionForTelegram({
      title: video.title,
      description: video.description,
      categoryNames: video.categories.map((c) => c.name),
    });
  }

  const channelResults: ChannelPostResult[] = [];

  for (let i = 0; i < channels.length; i += 1) {
    const channel = channels[i];
    try {
      const { messageId } = await postVideoToChannel(
        video,
        channel,
        cachedImage,
        buttonConfig,
        localized,
      );
      channelResults.push({
        channelDbId: channel.id,
        name: channel.name,
        channelId: channel.channel_id,
        ok: true,
        messageId,
      });
    } catch (error) {
      channelResults.push({
        channelDbId: channel.id,
        name: channel.name,
        channelId: channel.channel_id,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    if (i < channels.length - 1) {
      await sleep(INTER_CHANNEL_DELAY_MS);
    }
  }

  const success = channelResults.find((row) => row.ok);
  return {
    ok: Boolean(success),
    messageId: success?.messageId,
    channelResults,
  };
}

async function loadVideoCategories(
  db: Awaited<ReturnType<typeof createAdminDataClient>>,
  videoIds: string[],
): Promise<Map<string, TelegramCategory[]>> {
  const map = new Map<string, TelegramCategory[]>();
  if (videoIds.length === 0) return map;

  const { data: links, error: linkError } = await db
    .from("video_categories")
    .select("video_id,category_id")
    .in("video_id", videoIds);
  if (linkError || !links?.length) return map;

  const categoryIds = [...new Set(links.map((row) => row.category_id))];
  const { data: categories } = await db
    .from("categories")
    .select("id,name,slug")
    .in("id", categoryIds);
  const byId = new Map(
    (categories ?? []).map((row) => [row.id, { name: row.name as string, slug: row.slug as string }]),
  );

  for (const link of links) {
    const cat = byId.get(link.category_id);
    if (!cat?.name || !cat?.slug) continue;
    const list = map.get(link.video_id) ?? [];
    if (!list.some((item) => item.slug === cat.slug)) {
      list.push(cat);
    }
    map.set(link.video_id, list);
  }
  return map;
}

/** Published videos not yet announced to Telegram (the daily queue). */
export async function runDailyTelegramPosts(options?: {
  limit?: number;
  /** When true (cron), only post if a schedule slot is due. */
  respectSchedule?: boolean;
  /** Manual "Post Now" for a specific schedule time — posts 1 video and marks that slot done today. */
  markScheduleSlot?: string;
}): Promise<
  TelegramPostResult & {
    skippedReason?: string;
    scheduleSlot?: string | null;
    dailyLimit?: number;
  }
> {
  if (!botTokenConfigured()) {
    throw new Error("Configure TELEGRAM_BOT_TOKEN in nextjs-frontend/.env.local");
  }

  const db = await createAdminDataClient();
  const [channels, buttonConfig, settings] = await Promise.all([
    loadActiveTelegramChannels(db),
    loadTelegramButtonConfig(db),
    loadTelegramPostSettings(db),
  ]);
  if (channels.length === 0) {
    throw new Error(
      "No active Telegram channels. Add channels in Admin → Telegram, or set TELEGRAM_CHANNEL_ID.",
    );
  }

  let limit = options?.limit ?? (settings.scheduleTimes.length || settings.dailyLimit);
  let scheduleSlot: string | null = null;
  const manualSlot = options?.markScheduleSlot
    ? normalizeScheduleTime(options.markScheduleSlot)
    : null;

  if (manualSlot) {
    if (!settings.scheduleTimes.includes(manualSlot)) {
      throw new Error(`Schedule time ${manualSlot} is not in the daily setup.`);
    }
    scheduleSlot = manualSlot;
    limit = options?.limit ?? 1;
  } else if (options?.respectSchedule) {
    const due = findDueScheduleSlot(settings.scheduleTimes, settings.scheduleState);
    if (!due) {
      return {
        posted: 0,
        skipped: 0,
        failed: 0,
        channels: channels.length,
        videos: [],
        skippedReason: "No due schedule slot.",
        scheduleSlot: null,
        dailyLimit: settings.scheduleTimes.length,
      };
    }
    // One scheduled time = one video broadcast to every active channel.
    scheduleSlot = due.slot;
    limit = options?.limit ?? 1;
  }

  const rows = await fetchPendingTelegramVideos(db, { limit });
  const result = await postBatch(db, rows, channels, buttonConfig, "cron");

  if (scheduleSlot && (options?.respectSchedule || manualSlot)) {
    const yangon = getYangonNow();
    await markScheduleSlotDone({
      date: yangon.date,
      slot: scheduleSlot,
      previous: settings.scheduleState,
      db,
    });
  }

  return {
    ...result,
    scheduleSlot,
    dailyLimit: settings.scheduleTimes.length || settings.dailyLimit,
  };
}

/**
 * Immediately broadcast one published unposted video to active channels.
 * Marks telegram_posted_at on success so cron will not pick it again.
 */
export async function postTelegramVideoNow(options: {
  videoId: string;
  channelIds?: string[];
}): Promise<TelegramPostResult> {
  if (!botTokenConfigured()) {
    throw new Error("Configure TELEGRAM_BOT_TOKEN in nextjs-frontend/.env.local");
  }

  const videoId = options.videoId?.trim();
  if (!videoId) throw new Error("videoId is required");

  const db = await createAdminDataClient();
  let channels = await loadActiveTelegramChannels(db);
  if (options.channelIds?.length) {
    const wanted = new Set(options.channelIds.map((id) => id.trim()).filter(Boolean));
    channels = channels.filter(
      (channel) => wanted.has(channel.id) || wanted.has(channel.channel_id),
    );
  }
  if (channels.length === 0) {
    throw new Error("No matching active Telegram channels.");
  }

  const buttonConfig = await loadTelegramButtonConfig(db);
  const { data: video, error } = await db
    .from("videos")
    .select("id,title,description,thumbnail_url,telegram_posted_at,status,deleted_at")
    .eq("id", videoId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!video) throw new Error("Video not found.");
  if (video.status !== "published") {
    throw new Error("Only published videos can be posted to Telegram.");
  }
  if (video.deleted_at) throw new Error("Video is in trash.");
  if (video.telegram_posted_at) {
    return {
      posted: 0,
      skipped: 1,
      failed: 0,
      channels: channels.length,
      videos: [
        {
          id: video.id,
          title: video.title,
          error: "Already posted to Telegram.",
        },
      ],
    };
  }

  return postBatch(
    db,
    [
      {
        id: video.id,
        title: video.title,
        description: video.description,
        thumbnail_url: video.thumbnail_url,
      },
    ],
    channels,
    buttonConfig,
    "manual",
  );
}

type PendingRow = {
  id: string;
  title: string;
  description?: string | null;
  thumbnail_url?: string | null;
  created_at?: string | null;
  telegram_queue_position?: number | null;
};

async function fetchPendingTelegramVideos(
  db: Awaited<ReturnType<typeof createAdminDataClient>>,
  options?: { limit?: number; includeSkipped?: boolean },
): Promise<PendingRow[]> {
  const limit = options?.limit;
  const select =
    "id,title,description,thumbnail_url,created_at,telegram_queue_position,telegram_skip_auto,telegram_posted_at,status,deleted_at";

  let query = db
    .from("videos")
    .select(select)
    .eq("status", "published")
    .is("telegram_posted_at", null)
    .is("deleted_at", null)
    .eq("is_active", true)
    .order("telegram_queue_position", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true });

  if (!options?.includeSkipped) {
    query = query.eq("telegram_skip_auto", false);
  }
  if (limit) query = query.limit(limit);

  const { data, error } = await query;
  if (!error) return (data ?? []) as PendingRow[];

  // Fallbacks for environments missing newer columns.
  if (/is_active|telegram_skip_auto|telegram_queue_position|deleted_at/i.test(error.message)) {
    let fallback = db
      .from("videos")
      .select("id,title,description,thumbnail_url,created_at,telegram_posted_at,status")
      .eq("status", "published")
      .is("telegram_posted_at", null)
      .order("created_at", { ascending: true });
    if (limit) fallback = fallback.limit(limit);
    const retry = await fallback;
    if (retry.error) throw new Error(retry.error.message);
    return (retry.data ?? []) as PendingRow[];
  }
  throw new Error(error.message);
}

export async function listTelegramQueue(limit = 100): Promise<{
  waitingCount: number;
  videos: Array<{
    id: string;
    title: string;
    created_at: string | null;
    telegram_queue_position: number | null;
  }>;
}> {
  const db = await createAdminDataClient();
  const rows = await fetchPendingTelegramVideos(db, { limit: Math.max(1, Math.min(limit, 200)) });

  // Count separately for accuracy.
  let waitingCount = rows.length;
  const { count, error } = await db
    .from("videos")
    .select("id", { count: "exact", head: true })
    .eq("status", "published")
    .is("telegram_posted_at", null)
    .is("deleted_at", null)
    .eq("telegram_skip_auto", false);
  if (!error && typeof count === "number") waitingCount = count;

  return {
    waitingCount,
    videos: rows.map((row) => ({
      id: row.id,
      title: row.title,
      created_at: row.created_at ?? null,
      telegram_queue_position: row.telegram_queue_position ?? null,
    })),
  };
}

export async function searchTelegramEligibleVideos(query: string, limit = 20) {
  const db = await createAdminDataClient();
  const q = query.trim();
  let request = db
    .from("videos")
    .select("id,title,created_at,telegram_posted_at,telegram_skip_auto,status")
    .eq("status", "published")
    .is("deleted_at", null)
    .is("telegram_posted_at", null)
    .order("created_at", { ascending: false })
    .limit(Math.max(1, Math.min(limit, 50)));

  if (q) request = request.ilike("title", `%${q}%`);

  const { data, error } = await request;
  if (error) {
    if (/deleted_at|telegram_skip_auto/i.test(error.message)) {
      let retry = db
        .from("videos")
        .select("id,title,created_at,telegram_posted_at,status")
        .eq("status", "published")
        .is("telegram_posted_at", null)
        .order("created_at", { ascending: false })
        .limit(Math.max(1, Math.min(limit, 50)));
      if (q) retry = retry.ilike("title", `%${q}%`);
      const second = await retry;
      if (second.error) throw new Error(second.error.message);
      return second.data ?? [];
    }
    throw new Error(error.message);
  }
  return data ?? [];
}

/** Pin video to the front of the auto-post queue. */
export async function addVideoToTelegramQueue(videoId: string): Promise<void> {
  const db = await createAdminDataClient();
  const { data: video, error } = await db
    .from("videos")
    .select("id,status,telegram_posted_at,deleted_at")
    .eq("id", videoId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!video) throw new Error("Video not found.");
  if (video.status !== "published") throw new Error("Only published videos can join the queue.");
  if (video.deleted_at) throw new Error("Video is in trash.");
  if (video.telegram_posted_at) throw new Error("Video was already posted to Telegram.");

  const { data: top } = await db
    .from("videos")
    .select("telegram_queue_position")
    .eq("status", "published")
    .is("telegram_posted_at", null)
    .eq("telegram_skip_auto", false)
    .not("telegram_queue_position", "is", null)
    .order("telegram_queue_position", { ascending: true })
    .limit(1);

  const minPos = top?.[0]?.telegram_queue_position;
  const nextPos = typeof minPos === "number" ? minPos - 1 : 1;

  const { error: updateError } = await db
    .from("videos")
    .update({
      telegram_queue_position: nextPos,
      telegram_skip_auto: false,
      updated_at: new Date().toISOString(),
    })
    .eq("id", videoId);
  if (updateError) throw new Error(updateError.message);
}

/** Exclude from auto/cron queue (still published; can be re-added or posted manually). */
export async function removeVideoFromTelegramQueue(videoId: string): Promise<void> {
  const db = await createAdminDataClient();
  const { error } = await db
    .from("videos")
    .update({
      telegram_skip_auto: true,
      telegram_queue_position: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", videoId)
    .is("telegram_posted_at", null);
  if (error) throw new Error(error.message);
}

/** Reorder waiting queue — videoIds[0] posts first. */
export async function reorderTelegramQueue(videoIds: string[]): Promise<void> {
  const ids = videoIds.map((id) => id.trim()).filter(Boolean);
  if (ids.length === 0) throw new Error("videoIds required");

  const db = await createAdminDataClient();
  const now = new Date().toISOString();
  for (let index = 0; index < ids.length; index += 1) {
    const { error } = await db
      .from("videos")
      .update({
        telegram_queue_position: index + 1,
        telegram_skip_auto: false,
        updated_at: now,
      })
      .eq("id", ids[index])
      .eq("status", "published")
      .is("telegram_posted_at", null);
    if (error) throw new Error(error.message);
  }
}

async function postBatch(
  db: Awaited<ReturnType<typeof createAdminDataClient>>,
  rows: Array<{
    id: string;
    title: string;
    description?: string | null;
    thumbnail_url?: string | null;
  }>,
  channels: TelegramChannel[],
  buttonConfig: {
    buttons: TelegramButtonConfig[];
    includeCategoryButtons: boolean;
  },
  source: TelegramLogSource = "cron",
): Promise<TelegramPostResult> {
  const categoryMap = await loadVideoCategories(
    db,
    rows.map((row) => row.id),
  );

  const result: TelegramPostResult = {
    posted: 0,
    skipped: 0,
    failed: 0,
    channels: channels.length,
    videos: [],
  };

  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const video: PendingVideo = {
      id: row.id,
      title: row.title,
      description: row.description,
      thumbnail_url: row.thumbnail_url,
      categories: categoryMap.get(row.id) ?? [],
    };

    try {
      const broadcast = await broadcastVideoToChannels(video, channels, buttonConfig, db);
      await writeTelegramLogsFromChannelResults({
        videoId: video.id,
        videoTitle: video.title,
        channelResults: broadcast.channelResults,
        source,
      });

      if (!broadcast.ok) {
        const sample =
          broadcast.channelResults.find((c) => c.error)?.error || "All channels failed.";
        result.failed += 1;
        result.videos.push({
          id: video.id,
          title: video.title,
          error: sample,
          channelResults: broadcast.channelResults,
        });
      } else {
        const updatePayload: Record<string, unknown> = {
          telegram_message_id: broadcast.messageId || null,
          telegram_posted_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        let { error } = await db
          .from("videos")
          .update({
            ...updatePayload,
            telegram_queue_position: null,
            telegram_skip_auto: false,
          })
          .eq("id", video.id)
          .is("telegram_posted_at", null);

        if (error && /telegram_queue_position|telegram_skip_auto/i.test(error.message)) {
          const retry = await db
            .from("videos")
            .update(updatePayload)
            .eq("id", video.id)
            .is("telegram_posted_at", null);
          error = retry.error;
        }

        if (error) {
          result.failed += 1;
          result.videos.push({
            id: video.id,
            title: video.title,
            error: error.message,
            channelResults: broadcast.channelResults,
          });
        } else {
          const partialFails = broadcast.channelResults.filter((c) => !c.ok);
          result.posted += 1;
          result.videos.push({
            id: video.id,
            title: video.title,
            messageId: broadcast.messageId,
            error:
              partialFails.length > 0
                ? `Partial: ${partialFails.map((c) => `${c.name}: ${c.error}`).join("; ")}`
                : undefined,
            channelResults: broadcast.channelResults,
          });
        }
      }
    } catch (error) {
      result.failed += 1;
      const message = error instanceof Error ? error.message : String(error);
      result.videos.push({
        id: video.id,
        title: video.title,
        error: message,
      });
      await writeTelegramLogsFromChannelResults({
        videoId: video.id,
        videoTitle: video.title,
        channelResults: [],
        source,
        fallbackError: message,
      });
      console.error("[telegram] post failed", {
        id: video.id,
        error: message,
      });
    }

    if (index < rows.length - 1) {
      await sleep(INTER_POST_DELAY_MS);
    }
  }

  return result;
}

export function getTelegramDailyConfig() {
  const watchBase = telegramWatchBaseUrl();
  const sampleWatch = watchBase ? `${watchBase}/watch/example` : null;
  return {
    configured: botTokenConfigured(),
    dailyCount: envDailyLimitFallback(),
    scheduleTimes: [] as string[],
    timezone: TELEGRAM_TIMEZONE,
    nextScheduleSlot: null as string | null,
    siteUrl: siteUrl(),
    watchBaseUrl: watchBase || null,
    watchButtonsEnabled: Boolean(sampleWatch && isTelegramSafeWatchUrl(sampleWatch)),
    channelId: process.env.TELEGRAM_CHANNEL_ID || null,
  };
}

async function discoverBotChats(): Promise<
  Array<{ id: string; title: string | null; type: string | null }>
> {
  try {
    const updates = await telegramApiJson("getUpdates", { limit: 50 });
    const list = Array.isArray(updates) ? updates : [];
    const map = new Map<string, { id: string; title: string | null; type: string | null }>();
    for (const update of list as Array<Record<string, unknown>>) {
      const candidates = [
        (update.message as { chat?: Record<string, unknown> } | undefined)?.chat,
        (update.channel_post as { chat?: Record<string, unknown> } | undefined)?.chat,
        (update.my_chat_member as { chat?: Record<string, unknown> } | undefined)?.chat,
        (update.chat_member as { chat?: Record<string, unknown> } | undefined)?.chat,
      ];
      for (const chat of candidates) {
        if (!chat?.id) continue;
        const id = String(chat.id);
        map.set(id, {
          id,
          title: typeof chat.title === "string" ? chat.title : null,
          type: typeof chat.type === "string" ? chat.type : null,
        });
      }
    }
    return [...map.values()].filter((chat) => chat.type === "channel" || chat.type === "supergroup");
  } catch {
    return [];
  }
}

/** Probe bot token + all active channels. */
export async function probeTelegramConnection(): Promise<TelegramQueueStatus["connection"]> {
  if (!botTokenConfigured()) {
    return {
      ok: false,
      botUsername: null,
      botId: null,
      chatTitle: null,
      chatType: null,
      error: "TELEGRAM_BOT_TOKEN is missing.",
      hint: "Set TELEGRAM_BOT_TOKEN in nextjs-frontend/.env.local and restart Next.js.",
      discoveredChats: [],
      channelStatuses: [],
    };
  }

  try {
    const me = await telegramApiJson("getMe", {});
    const botUsername = me?.username ? `@${me.username}` : null;
    const botId = me?.id ?? null;

    const channels = await loadActiveTelegramChannels();
    if (channels.length === 0) {
      const discoveredChats = await discoverBotChats();
      return {
        ok: false,
        botUsername,
        botId,
        chatTitle: null,
        chatType: null,
        error: "No active Telegram channels configured.",
        hint: "Add channels in Admin → Telegram (bot must be channel admin).",
        discoveredChats,
        channelStatuses: [],
      };
    }

    const channelStatuses: NonNullable<TelegramQueueStatus["connection"]["channelStatuses"]> = [];
    for (const channel of channels) {
      try {
        const chat = await telegramApiJson("getChat", { chat_id: channel.channel_id });
        channelStatuses.push({
          id: channel.id,
          name: channel.name,
          channel_id: channel.channel_id,
          ok: true,
          title: chat?.title ?? null,
          error: null,
        });
      } catch (error) {
        channelStatuses.push({
          id: channel.id,
          name: channel.name,
          channel_id: channel.channel_id,
          ok: false,
          title: null,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const okChannels = channelStatuses.filter((c) => c.ok);
    const failed = channelStatuses.filter((c) => !c.ok);
    if (okChannels.length === 0) {
      const discoveredChats = failed.some((f) => /chat not found/i.test(f.error || ""))
        ? await discoverBotChats()
        : [];
      return {
        ok: false,
        botUsername,
        botId,
        chatTitle: null,
        chatType: null,
        error: failed[0]?.error || "All channels unreachable.",
        hint: `Add ${botUsername || "the bot"} as admin on each channel (Post Messages).`,
        discoveredChats,
        channelStatuses,
      };
    }

    return {
      ok: true,
      botUsername,
      botId,
      chatTitle: okChannels.map((c) => c.title || c.name).join(", "),
      chatType: null,
      error:
        failed.length > 0
          ? `${failed.length} channel(s) unreachable: ${failed.map((c) => c.name).join(", ")}`
          : null,
      hint: failed.length > 0 ? "Inactive/unreachable channels are skipped only after toggle off, but posting still attempts all active rows." : null,
      discoveredChats: [],
      channelStatuses,
    };
  } catch (error) {
    return {
      ok: false,
      botUsername: null,
      botId: null,
      chatTitle: null,
      chatType: null,
      error: error instanceof Error ? error.message : String(error),
      hint: "TELEGRAM_BOT_TOKEN may be invalid, or api.telegram.org is unreachable.",
      discoveredChats: [],
      channelStatuses: [],
    };
  }
}

/** Queue depth + last cron/manual run for admin UI. */
export async function getTelegramQueueStatus(): Promise<TelegramQueueStatus> {
  const config = getTelegramDailyConfig();
  const db = await createAdminDataClient();
  const [connection, channels, settings] = await Promise.all([
    probeTelegramConnection(),
    loadActiveTelegramChannels(db),
    loadTelegramPostSettings(db),
  ]);

  const dailyCount = settings.scheduleTimes.length || settings.dailyLimit;
  let waitingCount = 0;
  let nextVideos: TelegramQueueStatus["nextVideos"] = [];

  try {
    const queue = await listTelegramQueue(Math.max(dailyCount, 40));
    waitingCount = queue.waitingCount;
    nextVideos = queue.videos;
  } catch {
    const previewLimit = Math.max(dailyCount, 5);
    const { data, error, count } = await db
      .from("videos")
      .select("id,title,created_at", { count: "exact" })
      .eq("status", "published")
      .is("telegram_posted_at", null)
      .order("created_at", { ascending: true })
      .limit(previewLimit);
    if (!error) {
      waitingCount = count ?? data?.length ?? 0;
      nextVideos = (data ?? []).map((row) => ({
        id: row.id,
        title: row.title,
        created_at: row.created_at ?? null,
      }));
    }
  }

  let lastRun: TelegramQueueStatus["lastRun"] = null;
  const { data: logs } = await db
    .from("admin_logs")
    .select("action,details,created_at")
    .in("action", ["telegram.daily_post", "telegram.manual_post", "telegram.manual_post_video"])
    .order("created_at", { ascending: false })
    .limit(1);

  const latest = logs?.[0];
  if (latest) {
    let posted: number | undefined;
    let failed: number | undefined;
    let sampleError: string | null = null;
    type LogDetails = {
      posted?: number;
      failed?: number;
      videos?: Array<{ error?: string }>;
    };
    let parsed: LogDetails | null = null;
    if (typeof latest.details === "string") {
      try {
        parsed = JSON.parse(latest.details) as LogDetails;
      } catch {
        parsed = null;
      }
    } else if (latest.details && typeof latest.details === "object") {
      parsed = latest.details as LogDetails;
    }
    if (parsed) {
      posted = parsed.posted;
      failed = parsed.failed;
      sampleError = parsed.videos?.find((v) => v.error)?.error ?? null;
    }
    lastRun = {
      action: latest.action,
      created_at: latest.created_at,
      posted,
      failed,
      sampleError,
    };
  }

  return {
    ...config,
    dailyCount,
    scheduleTimes: settings.scheduleTimes,
    timezone: settings.timezone || TELEGRAM_TIMEZONE,
    nextScheduleSlot: nextUpcomingSlot(settings),
    activeChannels: channels.map((c) => ({
      id: c.id,
      name: c.name,
      channel_id: c.channel_id,
    })),
    waitingCount,
    nextVideos,
    lastRun,
    connection,
  };
}
