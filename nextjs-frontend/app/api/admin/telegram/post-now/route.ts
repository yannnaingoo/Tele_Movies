import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { writeAdminLog } from "@/lib/auth/admin-log";
import {
  getTelegramQueueStatus,
  postTelegramVideoNow,
  runDailyTelegramPosts,
} from "@/lib/telegram/dailyPost";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PostBody = {
  videoId?: string;
  channelIds?: string[];
  limit?: number;
  /** When set, posts 1 video for that HH:MM slot and marks it done for today. */
  scheduleSlot?: string;
};

/**
 * Manual Telegram post trigger.
 * - No body / empty → run daily batch (cron-compatible queue)
 * - { videoId } → immediate one-video broadcast
 * - { scheduleSlot: "13:00" } → post 1 video now for that daily slot
 */
export async function POST(request: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const status = await getTelegramQueueStatus();
  if (!status.configured) {
    return NextResponse.json(
      {
        error: "Telegram is not configured. Set TELEGRAM_BOT_TOKEN in .env.local",
        config: status,
      },
      { status: 503 },
    );
  }

  if (!status.activeChannels.length) {
    return NextResponse.json(
      {
        error: "No active Telegram channels. Add/enable channels in Admin → Telegram.",
        config: status,
      },
      { status: 503 },
    );
  }

  let body: PostBody = {};
  try {
    const raw = await request.json();
    if (raw && typeof raw === "object") body = raw as PostBody;
  } catch {
    body = {};
  }

  try {
    const scheduleSlot =
      typeof body.scheduleSlot === "string" ? body.scheduleSlot.trim() : "";

    const result = body.videoId
      ? await postTelegramVideoNow({
          videoId: body.videoId,
          channelIds: Array.isArray(body.channelIds) ? body.channelIds : undefined,
        })
      : await runDailyTelegramPosts(
          scheduleSlot
            ? { limit: 1, markScheduleSlot: scheduleSlot }
            : {
                limit:
                  typeof body.limit === "number" && Number.isFinite(body.limit)
                    ? Math.max(1, Math.min(20, Math.floor(body.limit)))
                    : undefined,
              },
        );

    await writeAdminLog({
      action: body.videoId
        ? "telegram.manual_post_video"
        : scheduleSlot
          ? "telegram.manual_post_slot"
          : "telegram.manual_post",
      details: {
        videoId: body.videoId ?? null,
        scheduleSlot: scheduleSlot || null,
        posted: result.posted,
        failed: result.failed,
        skipped: result.skipped,
        channels: result.channels,
        videos: result.videos.map((v) => ({
          id: v.id,
          title: v.title,
          error: v.error,
          channelResults: v.channelResults,
        })),
      },
    });
    const queue = await getTelegramQueueStatus();
    return NextResponse.json({ ok: true, ...result, config: queue, queue });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Telegram post failed." },
      { status: 500 },
    );
  }
}

/** Queue depth, config, and last run for Admin Videos panel. */
export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const queue = await getTelegramQueueStatus();
    return NextResponse.json({ config: queue, queue });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load Telegram queue." },
      { status: 503 },
    );
  }
}
