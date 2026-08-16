import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentAdmin, requireAdmin } from "@/lib/auth/admin";
import { hashPassword } from "@/lib/auth/password";
import { writeAdminLog } from "@/lib/auth/admin-log";
import { resolveAdminBootstrapSecret } from "@/lib/env/server";
import { createServiceClient } from "@/lib/supabase/server";
import { adminCreateSchema, adminDeleteSchema, adminUpdateSchema } from "@/lib/validation/admins";

export const runtime = "nodejs";

const SERVICE_ROLE_HINT =
  "Set SUPABASE_SERVICE_ROLE_KEY as a server-only secret in Coolify (or Cloudflare Worker Runtime / .env.local).";

function secretsEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  try {
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function readBootstrapSecretFromBody(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const value = (body as { bootstrapSecret?: unknown }).bootstrapSecret;
  return typeof value === "string" ? value.trim() : "";
}

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const db = await createServiceClient();
    const { data, error } = await db
      .from("admin_users")
      .select("id,username,email,role,created_at")
      .order("created_at", { ascending: true });
    return NextResponse.json({ data, error: error?.message }, { status: error ? 400 : 200 });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Database unavailable.",
        hint: SERVICE_ROLE_HINT,
      },
      { status: 503 },
    );
  }
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  let db;
  try {
    // Service role required — admin_users RLS denies all anon/authenticated clients.
    db = await createServiceClient();
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Database unavailable.",
        hint: SERVICE_ROLE_HINT,
      },
      { status: 503 },
    );
  }

  const { count: existingCount, error: countError } = await db
    .from("admin_users")
    .select("id", { count: "exact", head: true });

  if (countError) {
    const privilegeHint = /permission denied/i.test(countError.message)
      ? " Apply supabase/migrations/029_public_table_privileges.sql (and 009–011)."
      : "";
    return NextResponse.json(
      {
        error: countError.message,
        hint:
          "Apply supabase/migrations/009_admin_password_users.sql, 010_admin_email_reset.sql, and 029_public_table_privileges.sql." +
          privilegeHint,
      },
      { status: 503 },
    );
  }

  const isBootstrap = (existingCount ?? 0) === 0;
  if (!isBootstrap && !(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (isBootstrap) {
    const expected = await resolveAdminBootstrapSecret();
    if (!expected) {
      return NextResponse.json(
        {
          error:
            "First-admin bootstrap requires ADMIN_BOOTSTRAP_SECRET or ADMIN_SESSION_SECRET on the server.",
          hint: "Set ADMIN_SESSION_SECRET (and optionally ADMIN_BOOTSTRAP_SECRET) in Coolify / .env.local, then retry.",
        },
        { status: 503 },
      );
    }
    const provided = readBootstrapSecretFromBody(body);
    if (!provided || !secretsEqual(provided, expected)) {
      return NextResponse.json(
        {
          error: "Invalid bootstrap secret.",
          hint: "Enter the same value as ADMIN_BOOTSTRAP_SECRET (or ADMIN_SESSION_SECRET if bootstrap secret is unset).",
        },
        { status: 401 },
      );
    }
  }

  const deleteParsed = adminDeleteSchema.safeParse(body);
  if (deleteParsed.success) {
    if (isBootstrap) {
      return NextResponse.json({ error: "Nothing to delete." }, { status: 400 });
    }
    const me = await getCurrentAdmin();
    if (me?.id === deleteParsed.data.id) {
      return NextResponse.json(
        { error: "You cannot delete the admin account you are currently signed in as." },
        { status: 400 },
      );
    }
    if ((existingCount ?? 0) <= 1) {
      return NextResponse.json({ error: "Cannot delete the last admin account." }, { status: 400 });
    }
    const { data: removed } = await db
      .from("admin_users")
      .select("id,username,email")
      .eq("id", deleteParsed.data.id)
      .maybeSingle();
    const { error } = await db.from("admin_users").delete().eq("id", deleteParsed.data.id);
    if (!error) {
      await writeAdminLog({
        action: "admin.delete",
        details: { id: deleteParsed.data.id, username: removed?.username, email: removed?.email },
      });
    }
    return NextResponse.json({ deleted: !error, error: error?.message }, { status: error ? 400 : 200 });
  }

  const updateParsed = adminUpdateSchema.safeParse(body);
  if (updateParsed.success) {
    if (isBootstrap) {
      return NextResponse.json({ error: "Create an admin first." }, { status: 400 });
    }
    const payload: Record<string, unknown> = {
      username: updateParsed.data.username,
      email: updateParsed.data.email,
    };
    if (updateParsed.data.role) payload.role = updateParsed.data.role;
    if (updateParsed.data.password) {
      payload.password_hash = await hashPassword(updateParsed.data.password);
      payload.reset_token = null;
      payload.reset_token_expires = null;
    }

    const { data, error } = await db
      .from("admin_users")
      .update(payload)
      .eq("id", updateParsed.data.id)
      .select("id,username,email,role,created_at")
      .single();

    if (error) {
      const message = /duplicate|unique/i.test(error.message)
        ? "Username or email is already taken."
        : error.message;
      return NextResponse.json({ error: message }, { status: 400 });
    }
    await writeAdminLog({
      action: "admin.update",
      details: { id: data.id, username: data.username, email: data.email, role: data.role },
    });
    return NextResponse.json({ data, updated: true });
  }

  const parsed = adminCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const password_hash = await hashPassword(parsed.data.password);
  const row = {
    username: parsed.data.username,
    email: parsed.data.email,
    password_hash,
    role: isBootstrap ? "superadmin" : parsed.data.role,
  };

  const { data, error } = await db
    .from("admin_users")
    .insert(row)
    .select("id,username,email,role,created_at")
    .single();

  if (error) {
    const message = /duplicate|unique/i.test(error.message)
      ? "Username or email is already taken."
      : /permission denied/i.test(error.message)
        ? `${error.message} Apply supabase/migrations/029_public_table_privileges.sql.`
        : error.message;
    return NextResponse.json({ error: message }, { status: 400 });
  }

  await writeAdminLog({
    adminId: isBootstrap ? data.id : undefined,
    action: isBootstrap ? "admin.bootstrap" : "admin.create",
    details: { id: data.id, username: data.username, email: data.email, role: data.role },
  });
  return NextResponse.json({ data, bootstrapped: isBootstrap });
}
