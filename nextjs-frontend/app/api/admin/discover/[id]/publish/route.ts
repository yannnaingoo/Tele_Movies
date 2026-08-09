import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { createAdminDataClient } from "@/lib/supabase/server";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  let db;
  try {
    db = await createAdminDataClient();
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Admin database client unavailable." }, { status: 503 });
  }
  const { data, error } = await db
    .from("videos")
    .update({ status: "published", updated_at: new Date().toISOString() })
    .eq("id", id)
    .in("status", ["pending", "draft"])
    .select("id,title")
    .maybeSingle();
  if (error || !data) {
    return NextResponse.json(
      { error: error?.message ?? "Video is unavailable or already published." },
      { status: 400 },
    );
  }

  // Do not post to Telegram immediately — daily cron / manual trigger handles the queue
  // (videos.telegram_posted_at IS NULL).
  return NextResponse.json({
    data,
    telegram: "queued_for_daily_post",
    message: "Published. Video is queued for the daily Telegram auto-poster.",
  });
}
