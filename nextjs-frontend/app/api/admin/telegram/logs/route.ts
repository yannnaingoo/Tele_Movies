import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { createAdminDataClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parsePage(value: string | null): number {
  const n = Number.parseInt(value || "1", 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/** Admin Telegram post analytics: list + success rate. */
export async function GET(request: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const page = parsePage(searchParams.get("page"));
  const pageSize = Math.min(Math.max(Number.parseInt(searchParams.get("pageSize") || "25", 10) || 25, 1), 100);
  const status = (searchParams.get("status") || "").toUpperCase();
  const q = (searchParams.get("q") || "").trim();

  try {
    const db = await createAdminDataClient();
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    let listQuery = db
      .from("telegram_logs")
      .select(
        "id,video_id,video_title,channel_db_id,channel_name,channel_id,status,error_message,message_id,source,posted_at",
        { count: "exact" },
      )
      .order("posted_at", { ascending: false })
      .range(from, to);

    if (status === "SUCCESS" || status === "FAILED") {
      listQuery = listQuery.eq("status", status);
    }
    if (q) {
      listQuery = listQuery.or(
        `video_title.ilike.%${q}%,channel_name.ilike.%${q}%,error_message.ilike.%${q}%,channel_id.ilike.%${q}%`,
      );
    }

    const { data, error, count } = await listQuery;
    if (error) {
      if (/telegram_logs/i.test(error.message)) {
        return NextResponse.json(
          {
            error:
              "telegram_logs table missing. Apply supabase/migrations/019_telegram_logs_and_link_health.sql",
          },
          { status: 400 },
        );
      }
      throw new Error(error.message);
    }

    // Stats over last 30 days (and all-time totals).
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const [{ count: success30 }, { count: failed30 }, { count: successAll }, { count: failedAll }] =
      await Promise.all([
        db
          .from("telegram_logs")
          .select("id", { count: "exact", head: true })
          .eq("status", "SUCCESS")
          .gte("posted_at", since),
        db
          .from("telegram_logs")
          .select("id", { count: "exact", head: true })
          .eq("status", "FAILED")
          .gte("posted_at", since),
        db
          .from("telegram_logs")
          .select("id", { count: "exact", head: true })
          .eq("status", "SUCCESS"),
        db
          .from("telegram_logs")
          .select("id", { count: "exact", head: true })
          .eq("status", "FAILED"),
      ]);

    const s30 = success30 ?? 0;
    const f30 = failed30 ?? 0;
    const total30 = s30 + f30;
    const sAll = successAll ?? 0;
    const fAll = failedAll ?? 0;
    const totalAll = sAll + fAll;

    const total = count ?? 0;
    return NextResponse.json({
      data: data ?? [],
      page,
      pageSize,
      total,
      pageCount: total === 0 ? 1 : Math.ceil(total / pageSize),
      stats: {
        success30: s30,
        failed30: f30,
        total30,
        successRate30: total30 === 0 ? null : Math.round((s30 / total30) * 1000) / 10,
        successAll: sAll,
        failedAll: fAll,
        totalAll,
        successRateAll: totalAll === 0 ? null : Math.round((sAll / totalAll) * 1000) / 10,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load Telegram logs." },
      { status: 500 },
    );
  }
}
