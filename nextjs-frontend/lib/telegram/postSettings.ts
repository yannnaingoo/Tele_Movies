import { createAdminDataClient } from "@/lib/supabase/server";

export const TELEGRAM_TIMEZONE = "Asia/Yangon";
export const MIN_DAILY_LIMIT = 1;
export const MAX_DAILY_LIMIT = 20;
export const DEFAULT_DAILY_LIMIT = 3;
export const DEFAULT_SCHEDULE_TIMES = ["15:30"] as const;
/** Minutes after a slot start during which the cron may still fire it. */
export const SCHEDULE_MATCH_WINDOW_MINUTES = 20;

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export type TelegramScheduleState = {
  date: string;
  slots: string[];
};

export type TelegramPostScheduleSettings = {
  includeCategoryButtons: boolean;
  dailyLimit: number;
  scheduleTimes: string[];
  timezone: string;
  scheduleState: TelegramScheduleState;
  updatedAt: string | null;
};

function clampDailyLimit(raw: unknown, fallback = DEFAULT_DAILY_LIMIT): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(MAX_DAILY_LIMIT, Math.max(MIN_DAILY_LIMIT, Math.floor(n)));
}

export function envDailyLimitFallback(): number {
  return clampDailyLimit(process.env.TELEGRAM_DAILY_POST_COUNT || DEFAULT_DAILY_LIMIT);
}

export function normalizeScheduleTime(raw: string): string | null {
  const trimmed = raw.trim();
  if (!TIME_RE.test(trimmed)) return null;
  return trimmed;
}

export function normalizeScheduleTimes(input: unknown): string[] {
  const list = Array.isArray(input) ? input : [];
  const unique = new Set<string>();
  for (const item of list) {
    if (typeof item !== "string") continue;
    const normalized = normalizeScheduleTime(item);
    if (normalized) unique.add(normalized);
  }
  const sorted = [...unique].sort();
  return sorted.length > 0 ? sorted : [...DEFAULT_SCHEDULE_TIMES];
}

function parseScheduleState(raw: unknown): TelegramScheduleState {
  if (!raw || typeof raw !== "object") {
    return { date: "", slots: [] };
  }
  const obj = raw as Record<string, unknown>;
  const date = typeof obj.date === "string" ? obj.date : "";
  const slots = Array.isArray(obj.slots)
    ? obj.slots.filter((s): s is string => typeof s === "string" && TIME_RE.test(s))
    : [];
  return { date, slots };
}

type YangonNow = {
  date: string;
  hour: number;
  minute: number;
  totalMinutes: number;
};

export function getYangonNow(date = new Date()): YangonNow {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TELEGRAM_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const map = Object.fromEntries(parts.filter((p) => p.type !== "literal").map((p) => [p.type, p.value]));
  const hour = Number(map.hour);
  const minute = Number(map.minute);
  return {
    date: `${map.year}-${map.month}-${map.day}`,
    hour,
    minute,
    totalMinutes: hour * 60 + minute,
  };
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/**
 * Pick the schedule slot that should fire now (if any).
 * Prefers slots inside the active window; otherwise catches up the earliest
 * incomplete slot that is already past (so hourly/late crons still work).
 */
export function findDueScheduleSlot(
  scheduleTimes: string[],
  scheduleState: TelegramScheduleState,
  now = new Date(),
): { slot: string; slotIndex: number; date: string } | null {
  const times = normalizeScheduleTimes(scheduleTimes);
  const yangon = getYangonNow(now);
  const completed =
    scheduleState.date === yangon.date ? new Set(scheduleState.slots) : new Set<string>();

  let windowMatch: { slot: string; slotIndex: number; date: string } | null = null;
  let catchUp: { slot: string; slotIndex: number; date: string } | null = null;

  for (let i = 0; i < times.length; i += 1) {
    const slot = times[i];
    if (completed.has(slot)) continue;
    const start = timeToMinutes(slot);
    if (yangon.totalMinutes >= start && yangon.totalMinutes < start + SCHEDULE_MATCH_WINDOW_MINUTES) {
      windowMatch = { slot, slotIndex: i, date: yangon.date };
      break;
    }
    if (yangon.totalMinutes >= start && !catchUp) {
      catchUp = { slot, slotIndex: i, date: yangon.date };
    }
  }

  return windowMatch ?? catchUp;
}

export async function loadTelegramPostSettings(
  db?: Awaited<ReturnType<typeof createAdminDataClient>>,
): Promise<TelegramPostScheduleSettings> {
  const fallback: TelegramPostScheduleSettings = {
    includeCategoryButtons: true,
    dailyLimit: envDailyLimitFallback(),
    scheduleTimes: [...DEFAULT_SCHEDULE_TIMES],
    timezone: TELEGRAM_TIMEZONE,
    scheduleState: { date: "", slots: [] },
    updatedAt: null,
  };

  try {
    const client = db ?? (await createAdminDataClient());
    const { data, error } = await client
      .from("telegram_post_settings")
      .select(
        "include_category_buttons,daily_limit,schedule_times,timezone,schedule_state,updated_at",
      )
      .eq("id", 1)
      .maybeSingle();

    if (error) {
      if (/telegram_post_settings|daily_limit|schedule_times|schema cache|column/i.test(error.message)) {
        return fallback;
      }
      throw new Error(error.message);
    }

    if (!data) return fallback;

    const scheduleTimes = normalizeScheduleTimes(data.schedule_times);
    // One schedule time = one video/day slot; dailyLimit mirrors slot count.
    const dailyLimit = clampDailyLimit(
      scheduleTimes.length || data.daily_limit,
      envDailyLimitFallback(),
    );

    return {
      includeCategoryButtons: data.include_category_buttons ?? true,
      dailyLimit,
      scheduleTimes,
      timezone: typeof data.timezone === "string" && data.timezone ? data.timezone : TELEGRAM_TIMEZONE,
      scheduleState: parseScheduleState(data.schedule_state),
      updatedAt: data.updated_at ?? null,
    };
  } catch {
    return fallback;
  }
}

export async function markScheduleSlotDone(options: {
  date: string;
  slot: string;
  previous: TelegramScheduleState;
  db?: Awaited<ReturnType<typeof createAdminDataClient>>;
}): Promise<void> {
  const client = options.db ?? (await createAdminDataClient());
  const slots =
    options.previous.date === options.date
      ? [...new Set([...options.previous.slots, options.slot])].sort()
      : [options.slot];
  const nextState: TelegramScheduleState = { date: options.date, slots };

  const { error } = await client.from("telegram_post_settings").upsert({
    id: 1,
    schedule_state: nextState,
    updated_at: new Date().toISOString(),
  });

  if (error && !/schedule_state|schema cache|column/i.test(error.message)) {
    throw new Error(error.message);
  }
}

export async function saveTelegramPostScheduleSettings(input: {
  scheduleTimes: string[];
  includeCategoryButtons?: boolean;
}): Promise<TelegramPostScheduleSettings> {
  const scheduleTimes = normalizeScheduleTimes(input.scheduleTimes).slice(0, MAX_DAILY_LIMIT);
  const dailyLimit = clampDailyLimit(scheduleTimes.length);
  const db = await createAdminDataClient();

  const patch: Record<string, unknown> = {
    id: 1,
    daily_limit: dailyLimit,
    schedule_times: scheduleTimes,
    timezone: TELEGRAM_TIMEZONE,
    updated_at: new Date().toISOString(),
  };
  if (typeof input.includeCategoryButtons === "boolean") {
    patch.include_category_buttons = input.includeCategoryButtons;
  }

  const { data, error } = await db
    .from("telegram_post_settings")
    .upsert(patch)
    .select(
      "include_category_buttons,daily_limit,schedule_times,timezone,schedule_state,updated_at",
    )
    .single();

  if (error) {
    throw new Error(
      /daily_limit|schedule_times|schema cache|column/i.test(error.message)
        ? `${error.message} Apply supabase/migrations/024_telegram_post_schedule.sql in the Supabase SQL editor.`
        : error.message,
    );
  }

  const savedTimes = normalizeScheduleTimes(data.schedule_times);
  return {
    includeCategoryButtons: data.include_category_buttons ?? true,
    dailyLimit: clampDailyLimit(savedTimes.length || data.daily_limit, dailyLimit),
    scheduleTimes: savedTimes,
    timezone: data.timezone || TELEGRAM_TIMEZONE,
    scheduleState: parseScheduleState(data.schedule_state),
    updatedAt: data.updated_at ?? null,
  };
}
