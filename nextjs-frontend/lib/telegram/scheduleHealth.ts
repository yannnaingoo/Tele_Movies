import { createAdminDataClient } from "@/lib/supabase/server";
import {
  findDueScheduleSlot,
  getYangonNow,
  loadTelegramPostSettings,
  TELEGRAM_TIMEZONE,
  type TelegramPostScheduleSettings,
  type TelegramScheduleState,
} from "@/lib/telegram/postSettings";

/** Cron is every 15 minutes; warn after 2 missed ticks, critical after ~4. */
export const CRON_STALE_WARN_MINUTES = 35;
export const CRON_STALE_CRITICAL_MINUTES = 70;

export type CronHealthOutcome = "posted" | "skipped" | "error";

export type TelegramCronHealth = {
  lastHitAt: string | null;
  lastOutcome: CronHealthOutcome | null;
  lastSkippedReason: string | null;
  lastError: string | null;
  lastPosted: number;
  lastFailed: number;
  lastScheduleSlot: string | null;
  hitCountToday: number;
  date: string;
};

export type ScheduleHealthLevel = "healthy" | "warning" | "critical" | "unknown";

export type ScheduleSlotStatus = {
  time: string;
  status: "done" | "due" | "upcoming" | "missed";
};

export type ScheduleHealthReport = {
  level: ScheduleHealthLevel;
  statusLabel: string;
  warnings: string[];
  timezone: string;
  yangonNow: {
    date: string;
    time: string;
  };
  scheduleTimes: string[];
  slotsToday: ScheduleSlotStatus[];
  completedToday: string[];
  remainingToday: string[];
  nextSlot: string | null;
  dueSlot: string | null;
  cron: TelegramCronHealth;
  cronSecretConfigured: boolean;
  botConfigured: boolean;
  minutesSinceLastHit: number | null;
  expectedCron: string;
  waitingCount: number | null;
  updatedAt: string | null;
};

function emptyCronHealth(date = ""): TelegramCronHealth {
  return {
    lastHitAt: null,
    lastOutcome: null,
    lastSkippedReason: null,
    lastError: null,
    lastPosted: 0,
    lastFailed: 0,
    lastScheduleSlot: null,
    hitCountToday: 0,
    date,
  };
}

export function parseCronHealth(raw: unknown): TelegramCronHealth {
  const yangon = getYangonNow();
  if (!raw || typeof raw !== "object") return emptyCronHealth(yangon.date);
  const obj = raw as Record<string, unknown>;
  const date = typeof obj.date === "string" ? obj.date : yangon.date;
  const hitCountToday =
    date === yangon.date && typeof obj.hitCountToday === "number" && Number.isFinite(obj.hitCountToday)
      ? Math.max(0, Math.floor(obj.hitCountToday))
      : 0;

  const outcome = obj.lastOutcome;
  return {
    lastHitAt: typeof obj.lastHitAt === "string" ? obj.lastHitAt : null,
    lastOutcome:
      outcome === "posted" || outcome === "skipped" || outcome === "error" ? outcome : null,
    lastSkippedReason: typeof obj.lastSkippedReason === "string" ? obj.lastSkippedReason : null,
    lastError: typeof obj.lastError === "string" ? obj.lastError : null,
    lastPosted: typeof obj.lastPosted === "number" ? obj.lastPosted : 0,
    lastFailed: typeof obj.lastFailed === "number" ? obj.lastFailed : 0,
    lastScheduleSlot: typeof obj.lastScheduleSlot === "string" ? obj.lastScheduleSlot : null,
    hitCountToday,
    date: date === yangon.date ? date : yangon.date,
  };
}

function minutesBetween(fromIso: string, to = new Date()): number {
  const ms = to.getTime() - new Date(fromIso).getTime();
  return Math.max(0, Math.floor(ms / 60_000));
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function nextUpcomingSlot(
  scheduleTimes: string[],
  scheduleState: TelegramScheduleState,
): string | null {
  if (scheduleTimes.length === 0) return null;
  const due = findDueScheduleSlot(scheduleTimes, scheduleState);
  if (due) return due.slot;
  const yangon = getYangonNow();
  const done =
    scheduleState.date === yangon.date ? new Set(scheduleState.slots) : new Set<string>();
  const remaining = scheduleTimes.filter((t) => !done.has(t));
  if (remaining.length === 0) return scheduleTimes[0] ?? null;
  for (const t of remaining) {
    if (timeToMinutes(t) >= yangon.totalMinutes) return t;
  }
  return remaining[0] ?? null;
}

function buildSlotStatuses(
  scheduleTimes: string[],
  scheduleState: TelegramScheduleState,
): ScheduleSlotStatus[] {
  const yangon = getYangonNow();
  const done =
    scheduleState.date === yangon.date ? new Set(scheduleState.slots) : new Set<string>();
  const due = findDueScheduleSlot(scheduleTimes, scheduleState);

  return scheduleTimes.map((time) => {
    if (done.has(time)) return { time, status: "done" as const };
    if (due?.slot === time) return { time, status: "due" as const };
    if (timeToMinutes(time) < yangon.totalMinutes) return { time, status: "missed" as const };
    return { time, status: "upcoming" as const };
  });
}

export async function recordCronHealth(input: {
  outcome: CronHealthOutcome;
  skippedReason?: string | null;
  error?: string | null;
  posted?: number;
  failed?: number;
  scheduleSlot?: string | null;
  db?: Awaited<ReturnType<typeof createAdminDataClient>>;
}): Promise<TelegramCronHealth> {
  const client = input.db ?? (await createAdminDataClient());
  const yangon = getYangonNow();
  const nowIso = new Date().toISOString();

  let previous = emptyCronHealth(yangon.date);
  try {
    const { data } = await client
      .from("telegram_post_settings")
      .select("cron_health")
      .eq("id", 1)
      .maybeSingle();
    previous = parseCronHealth(data?.cron_health);
  } catch {
    // ignore — write best-effort
  }

  const hitCountToday =
    previous.date === yangon.date ? previous.hitCountToday + 1 : 1;

  const next: TelegramCronHealth = {
    lastHitAt: nowIso,
    lastOutcome: input.outcome,
    lastSkippedReason: input.outcome === "skipped" ? input.skippedReason ?? null : null,
    lastError: input.outcome === "error" ? input.error ?? "Unknown cron error" : null,
    lastPosted: input.posted ?? 0,
    lastFailed: input.failed ?? 0,
    lastScheduleSlot: input.scheduleSlot ?? null,
    hitCountToday,
    date: yangon.date,
  };

  const { error } = await client.from("telegram_post_settings").upsert({
    id: 1,
    cron_health: next,
    updated_at: nowIso,
  });

  if (error && !/cron_health|schema cache|column/i.test(error.message)) {
    console.warn("[telegram] failed to record cron_health", error.message);
  }

  return next;
}

async function loadCronHealthFromDb(
  db: Awaited<ReturnType<typeof createAdminDataClient>>,
): Promise<TelegramCronHealth> {
  const yangon = getYangonNow();
  const { data, error } = await db
    .from("telegram_post_settings")
    .select("cron_health")
    .eq("id", 1)
    .maybeSingle();

  if (error) {
    if (/cron_health|schema cache|column/i.test(error.message)) {
      return emptyCronHealth(yangon.date);
    }
    throw new Error(
      `${error.message} Apply supabase/migrations/026_telegram_cron_health.sql in the SQL editor.`,
    );
  }

  return parseCronHealth(data?.cron_health);
}

async function waitingCount(
  db: Awaited<ReturnType<typeof createAdminDataClient>>,
): Promise<number | null> {
  try {
    const { count, error } = await db
      .from("videos")
      .select("id", { count: "exact", head: true })
      .eq("status", "published")
      .is("telegram_posted_at", null)
      .is("deleted_at", null);
    if (error) return null;
    return count ?? 0;
  } catch {
    return null;
  }
}

function evaluateLevel(options: {
  cron: TelegramCronHealth;
  botConfigured: boolean;
  cronSecretConfigured: boolean;
  scheduleTimes: string[];
  slotsToday: ScheduleSlotStatus[];
}): { level: ScheduleHealthLevel; statusLabel: string; warnings: string[] } {
  const warnings: string[] = [];
  const { cron, botConfigured, cronSecretConfigured, scheduleTimes, slotsToday } = options;

  if (!botConfigured) {
    warnings.push("TELEGRAM_BOT_TOKEN is not set.");
  }
  if (!cronSecretConfigured) {
    warnings.push("CRON_SECRET is not set — Vercel/external cron cannot authorize.");
  }
  if (scheduleTimes.length === 0) {
    warnings.push("No schedule times configured.");
  }

  const minutesSinceLastHit = cron.lastHitAt ? minutesBetween(cron.lastHitAt) : null;
  const missed = slotsToday.filter((s) => s.status === "missed");
  if (missed.length > 0) {
    warnings.push(
      `${missed.length} slot(s) look missed today (${missed.map((s) => s.time).join(", ")}). Cron may be late or offline.`,
    );
  }
  if (cron.lastOutcome === "error" && cron.lastError) {
    warnings.push(`Last cron error: ${cron.lastError}`);
  }

  if (!cron.lastHitAt) {
    return {
      level: "unknown",
      statusLabel: "No cron heartbeat yet",
      warnings: [
        ...warnings,
        "Waiting for the first /api/cron/telegram-post hit. On Vercel Hobby, sub-daily crons may not run — use Pro or an external cron.",
      ],
    };
  }

  if (minutesSinceLastHit != null && minutesSinceLastHit >= CRON_STALE_CRITICAL_MINUTES) {
    return {
      level: "critical",
      statusLabel: `Cron stale (${minutesSinceLastHit}m since last hit)`,
      warnings: [
        ...warnings,
        "Expected a hit about every 15 minutes. Check Vercel Cron, CRON_SECRET, and deployment.",
      ],
    };
  }

  if (
    (minutesSinceLastHit != null && minutesSinceLastHit >= CRON_STALE_WARN_MINUTES) ||
    cron.lastOutcome === "error" ||
    missed.length > 0 ||
    !botConfigured ||
    !cronSecretConfigured
  ) {
    return {
      level:
        cron.lastOutcome === "error" || !botConfigured || !cronSecretConfigured
          ? "warning"
          : "warning",
      statusLabel:
        cron.lastOutcome === "error"
          ? "Last cron failed"
          : minutesSinceLastHit != null && minutesSinceLastHit >= CRON_STALE_WARN_MINUTES
            ? `Cron delayed (${minutesSinceLastHit}m)`
            : "Needs attention",
      warnings,
    };
  }

  return {
    level: "healthy",
    statusLabel:
      cron.lastOutcome === "skipped"
        ? "Cron OK — waiting for next slot"
        : cron.lastOutcome === "posted"
          ? "Cron OK — last tick posted"
          : "Cron healthy",
    warnings,
  };
}

export async function getScheduleHealthReport(
  settings?: TelegramPostScheduleSettings,
): Promise<ScheduleHealthReport> {
  const db = await createAdminDataClient();
  const loaded = settings ?? (await loadTelegramPostSettings(db));
  const cron = await loadCronHealthFromDb(db);
  const yangon = getYangonNow();
  const slotsToday = buildSlotStatuses(loaded.scheduleTimes, loaded.scheduleState);
  const completedToday =
    loaded.scheduleState.date === yangon.date ? [...loaded.scheduleState.slots].sort() : [];
  const remainingToday = loaded.scheduleTimes.filter((t) => !completedToday.includes(t));
  const due = findDueScheduleSlot(loaded.scheduleTimes, loaded.scheduleState);
  const botConfigured = Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim());
  const cronSecretConfigured = Boolean(process.env.CRON_SECRET?.trim());
  const wait = await waitingCount(db);

  const evaluated = evaluateLevel({
    cron,
    botConfigured,
    cronSecretConfigured,
    scheduleTimes: loaded.scheduleTimes,
    slotsToday,
  });

  const hh = String(yangon.hour).padStart(2, "0");
  const mm = String(yangon.minute).padStart(2, "0");

  return {
    level: evaluated.level,
    statusLabel: evaluated.statusLabel,
    warnings: evaluated.warnings,
    timezone: loaded.timezone || TELEGRAM_TIMEZONE,
    yangonNow: { date: yangon.date, time: `${hh}:${mm}` },
    scheduleTimes: loaded.scheduleTimes,
    slotsToday,
    completedToday,
    remainingToday,
    nextSlot: nextUpcomingSlot(loaded.scheduleTimes, loaded.scheduleState),
    dueSlot: due?.slot ?? null,
    cron,
    cronSecretConfigured,
    botConfigured,
    minutesSinceLastHit: cron.lastHitAt ? minutesBetween(cron.lastHitAt) : null,
    expectedCron: "*/15 * * * *",
    waitingCount: wait,
    updatedAt: loaded.updatedAt,
  };
}
