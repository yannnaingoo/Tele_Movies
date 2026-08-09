import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { createAdminDataClient } from "@/lib/supabase/server";

const DISCOVER_SELECT =
  "id,title,source_url,stream_url,embed_url,thumbnail_url,status,created_at,source_name";

export async function GET(request: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const db = await createAdminDataClient();
    const params = request.nextUrl.searchParams;
    const page = Math.max(1, Number(params.get("page") ?? "1") || 1);
    const pageSize = Math.min(Math.max(Number(params.get("pageSize") ?? "50") || 50, 1), 100);
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    const { data, error, count } = await db
      .from("videos")
      .select(DISCOVER_SELECT, { count: "exact" })
      .in("status", ["pending", "draft"])
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .range(from, to);

    const total = count ?? 0;
    return NextResponse.json({
      data: data ?? [],
      error: error?.message,
      page,
      pageSize,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
    }, { status: error ? 400 : 200 });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Admin database client unavailable.",
      },
      { status: 503 },
    );
  }
}
