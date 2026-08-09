import { NextResponse } from "next/server";
import { getCurrentAdmin, requireAdmin } from "@/lib/auth/admin";
import { createAdminDataClient } from "@/lib/supabase/server";

export async function GET() {
  let adminCount = 0;
  let tableReady = true;
  let configError: string | null = null;

  try {
    const db = await createAdminDataClient();
    const { count, error } = await db.from("admin_users").select("id", { count: "exact", head: true });
    if (error) {
      tableReady = false;
      const missingTable = /relation|does not exist|schema cache|admin_users/i.test(error.message);
      configError = missingTable
        ? "Admin users table missing. Apply supabase/migrations/009_admin_password_users.sql and 010_admin_email_reset.sql in the Supabase SQL editor."
        : error.message;
    } else {
      adminCount = count ?? 0;
    }
  } catch (error) {
    tableReady = false;
    configError =
      error instanceof Error
        ? error.message
        : "Database unavailable. Check Cloudflare Worker Runtime secrets for Supabase.";
  }

  const session = await getCurrentAdmin();
  const authenticated = await requireAdmin();

  return NextResponse.json({
    authenticated,
    admin: session ? { id: session.id, username: session.username, role: session.role } : null,
    needsBootstrap: tableReady && adminCount === 0,
    tableReady,
    configError,
  });
}
