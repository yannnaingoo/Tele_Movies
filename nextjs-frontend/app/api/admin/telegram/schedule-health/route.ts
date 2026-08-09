import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { getScheduleHealthReport } from "@/lib/telegram/scheduleHealth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/admin/telegram/schedule-health
 * Cron heartbeat + today's slot status for the Schedule Health Dashboard.
 */
export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const health = await getScheduleHealthReport();
    return NextResponse.json({ health });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not load schedule health. Apply migration 026 if needed.",
      },
      { status: 503 },
    );
  }
}
