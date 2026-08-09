import { NextRequest, NextResponse } from "next/server";
import { runDailyTelegramPosts, getTelegramDailyConfig } from "@/lib/telegram/dailyPost";
import { writeAdminLog } from "@/lib/auth/admin-log";
import { loadTelegramPostSettings } from "@/lib/telegram/postSettings";
import { recordCronHealth } from "@/lib/telegram/scheduleHealth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

function authorizeCron(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;

  const auth = request.headers.get("authorization") || "";
  if (auth === `Bearer ${secret}`) return true;

  const headerSecret = request.headers.get("x-cron-secret") || "";
  return headerSecret === secret;
}

/**
 * Telegram auto-poster (invoked frequently; posts only when a Yangon schedule slot is due).
 * Secure with CRON_SECRET (Authorization: Bearer <secret>).
 * Always records a cron heartbeat for the Schedule Health Dashboard.
 */
export async function GET(request: NextRequest) {
  return handle(request);
}

export async function POST(request: NextRequest) {
  return handle(request);
}

async function handle(request: NextRequest) {
  if (!authorizeCron(request)) {
    return NextResponse.json({ error: "Unauthorized cron request." }, { status: 401 });
  }

  const config = getTelegramDailyConfig();
  if (!config.configured) {
    await recordCronHealth({
      outcome: "error",
      error: "Telegram is not configured. Set TELEGRAM_BOT_TOKEN.",
    }).catch(() => undefined);
    return NextResponse.json(
      {
        error: "Telegram is not configured. Set TELEGRAM_BOT_TOKEN.",
        config,
      },
      { status: 503 },
    );
  }

  try {
    const settings = await loadTelegramPostSettings();
    const result = await runDailyTelegramPosts({ respectSchedule: true });

    if (result.skippedReason) {
      await recordCronHealth({
        outcome: "skipped",
        skippedReason: result.skippedReason,
        posted: result.posted,
        failed: result.failed,
        scheduleSlot: result.scheduleSlot,
      });
      return NextResponse.json({
        ok: true,
        ...result,
        skipped: true,
        reason: result.skippedReason,
        scheduleTimes: settings.scheduleTimes,
        timezone: settings.timezone,
        dailyLimit: settings.dailyLimit,
      });
    }

    await recordCronHealth({
      outcome: result.failed > 0 && result.posted === 0 ? "error" : "posted",
      error:
        result.failed > 0 && result.posted === 0
          ? result.videos.find((v) => v.error)?.error || "All channel posts failed."
          : null,
      posted: result.posted,
      failed: result.failed,
      scheduleSlot: result.scheduleSlot,
    });

    await writeAdminLog({
      action: "telegram.daily_post",
      details: {
        posted: result.posted,
        failed: result.failed,
        channels: result.channels,
        scheduleSlot: result.scheduleSlot,
        dailyLimit: result.dailyLimit,
        videos: result.videos.map((v) => ({
          id: v.id,
          title: v.title,
          error: v.error,
          channelResults: v.channelResults,
        })),
      },
    });
    return NextResponse.json({
      ok: true,
      ...result,
      scheduleTimes: settings.scheduleTimes,
      timezone: settings.timezone,
    });
  } catch (error) {
    console.error("[cron/telegram-post]", error);
    const message = error instanceof Error ? error.message : "Telegram daily post failed.";
    await recordCronHealth({ outcome: "error", error: message }).catch(() => undefined);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
