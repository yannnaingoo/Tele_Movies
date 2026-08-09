import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { writeAdminLog } from "@/lib/auth/admin-log";
import {
  MAX_DAILY_LIMIT,
  MIN_DAILY_LIMIT,
  normalizeScheduleTime,
  saveTelegramPostScheduleSettings,
  loadTelegramPostSettings,
  TELEGRAM_TIMEZONE,
} from "@/lib/telegram/postSettings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const patchSchema = z.object({
  schedule_times: z
    .array(z.string())
    .min(MIN_DAILY_LIMIT)
    .max(MAX_DAILY_LIMIT)
    .refine((times) => times.every((t) => normalizeScheduleTime(t) != null), {
      message: "Each schedule time must be HH:MM (24h).",
    }),
});

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const settings = await loadTelegramPostSettings();
    return NextResponse.json({
      settings: {
        daily_limit: settings.scheduleTimes.length,
        schedule_times: settings.scheduleTimes,
        timezone: settings.timezone || TELEGRAM_TIMEZONE,
        updated_at: settings.updatedAt,
        schedule_state: settings.scheduleState,
      },
      limits: { min: MIN_DAILY_LIMIT, max: MAX_DAILY_LIMIT },
      model: "one_video_per_slot",
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Database unavailable." },
      { status: 503 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid schedule settings." },
      { status: 400 },
    );
  }

  try {
    const settings = await saveTelegramPostScheduleSettings({
      scheduleTimes: parsed.data.schedule_times,
    });
    await writeAdminLog({
      action: "telegram.schedule_settings",
      details: {
        daily_limit: settings.dailyLimit,
        schedule_times: settings.scheduleTimes,
        timezone: settings.timezone,
        model: "one_video_per_slot",
      },
    });

    return NextResponse.json({
      settings: {
        daily_limit: settings.scheduleTimes.length,
        schedule_times: settings.scheduleTimes,
        timezone: settings.timezone,
        updated_at: settings.updatedAt,
        schedule_state: settings.scheduleState,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not save schedule settings." },
      { status: 400 },
    );
  }
}
