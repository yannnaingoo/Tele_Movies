import { NextResponse } from "next/server";
import { getCurrentAdmin, requireAdmin } from "@/lib/auth/admin";
import { createAdminDataClient } from "@/lib/supabase/server";

export async function GET() {
  let adminCount = 0;
  let tableReady = true;
  try {
    const db = await createAdminDataClient();
    const { count, error } = await db.from("admin_users").select("id", { count: "exact", head: true });
    if (error) {
      tableReady = false;
    } else {
      adminCount = count ?? 0;
    }
  } catch {
    tableReady = false;
  }

  const session = await getCurrentAdmin();
  const authenticated = await requireAdmin();

  return NextResponse.json({
    authenticated,
    admin: session ? { id: session.id, username: session.username, role: session.role } : null,
    needsBootstrap: tableReady && adminCount === 0,
    tableReady,
  });
}
