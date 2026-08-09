import { getCurrentAdmin } from "@/lib/auth/admin";
import { createAdminDataClient } from "@/lib/supabase/server";

export async function writeAdminLog(input: {
  action: string;
  details?: string | Record<string, unknown> | null;
  adminId?: string | null;
}): Promise<void> {
  try {
    const session = input.adminId ? { id: input.adminId } : await getCurrentAdmin();
    const details =
      input.details == null
        ? null
        : typeof input.details === "string"
          ? input.details
          : JSON.stringify(input.details);

    const db = await createAdminDataClient();
    await db.from("admin_logs").insert({
      admin_id: session?.id ?? null,
      action: input.action,
      details,
    });
  } catch {
    // Audit logging must never break primary admin actions.
  }
}
