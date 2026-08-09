import { createAdminDataClient } from "@/lib/supabase/server";

export type TelegramLogStatus = "SUCCESS" | "FAILED";
export type TelegramLogSource = "cron" | "manual";

export type TelegramChannelLogResult = {
  channelDbId: string;
  name: string;
  channelId: string;
  ok: boolean;
  messageId?: number;
  error?: string;
};

export type TelegramLogInsert = {
  videoId: string;
  videoTitle: string;
  channelDbId?: string | null;
  channelName?: string | null;
  channelId?: string | null;
  status: TelegramLogStatus;
  errorMessage?: string | null;
  messageId?: number | null;
  source: TelegramLogSource;
};

/** Persist one broadcast attempt per channel (never throws). */
export async function writeTelegramLog(entry: TelegramLogInsert): Promise<void> {
  try {
    const db = await createAdminDataClient();
    await db.from("telegram_logs").insert({
      video_id: entry.videoId,
      video_title: entry.videoTitle,
      channel_db_id: entry.channelDbId ?? null,
      channel_name: entry.channelName ?? null,
      channel_id: entry.channelId ?? null,
      status: entry.status,
      error_message: entry.errorMessage ?? null,
      message_id: entry.messageId ?? null,
      source: entry.source,
      posted_at: new Date().toISOString(),
    });
  } catch (error) {
    console.warn("[telegram_logs] write failed", error);
  }
}

export async function writeTelegramLogsFromChannelResults(input: {
  videoId: string;
  videoTitle: string;
  channelResults: TelegramChannelLogResult[];
  source: TelegramLogSource;
  fallbackError?: string | null;
}): Promise<void> {
  const { videoId, videoTitle, channelResults, source, fallbackError } = input;

  if (!channelResults.length) {
    await writeTelegramLog({
      videoId,
      videoTitle,
      status: "FAILED",
      errorMessage: fallbackError || "No channels attempted.",
      source,
    });
    return;
  }

  await Promise.all(
    channelResults.map((row) =>
      writeTelegramLog({
        videoId,
        videoTitle,
        channelDbId: row.channelDbId,
        channelName: row.name,
        channelId: row.channelId,
        status: row.ok ? "SUCCESS" : "FAILED",
        errorMessage: row.ok ? null : row.error || fallbackError || "Post failed.",
        messageId: row.messageId ?? null,
        source,
      }),
    ),
  );
}
