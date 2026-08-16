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
        ? "Admin users table missing. Apply supabase/migrations/009_admin_password_users.sql, 010_admin_email_reset.sql, and 029_public_table_privileges.sql."
        : /permission denied/i.test(error.message)
          ? `${error.message} Apply supabase/migrations/029_public_table_privileges.sql.`
          : error.message;
    } else {
      adminCount = count ?? 0;
    }
  } catch (error) {
    tableReady = false;
    configError =
      error instanceof Error
        ? error.message
        : "Database unavailable. Check SUPABASE_SERVICE_ROLE_KEY and that migrations 009–011 and 029 are applied.";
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
