import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { createAdminDataClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || "1") || 1);
  const pageSize = Math.min(50, Math.max(5, Number(url.searchParams.get("pageSize") || "20") || 20));
  const q = (url.searchParams.get("q") || "").trim();
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  try {
    const db = await createAdminDataClient();
    let query = db
      .from("admin_logs")
      .select("id,admin_id,action,details,created_at,admin_users(username,email)", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(from, to);

    if (q) {
      query = query.or(`action.ilike.%${q}%,details.ilike.%${q}%`);
    }

    const { data, error, count } = await query;
    if (error) {
      const hint = /admin_logs|schema cache/i.test(error.message)
        ? " Apply supabase/migrations/011_admin_logs.sql in the SQL Editor."
        : "";
      return NextResponse.json({ error: `${error.message}${hint}` }, { status: 400 });
    }

    const rows = (data ?? []).map((row) => {
      const admin = Array.isArray(row.admin_users) ? row.admin_users[0] : row.admin_users;
      return {
        id: row.id,
        admin_id: row.admin_id,
        action: row.action,
        details: row.details,
        created_at: row.created_at,
        admin_username: admin?.username ?? null,
        admin_email: admin?.email ?? null,
      };
    });

    return NextResponse.json({
      data: rows,
      page,
      pageSize,
      total: count ?? rows.length,
      pageCount: Math.max(1, Math.ceil((count ?? rows.length) / pageSize)),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Database unavailable." },
      { status: 503 },
    );
  }
}
