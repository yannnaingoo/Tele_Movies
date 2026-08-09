import { NextRequest, NextResponse } from "next/server";
import { createAdminDataClient } from "@/lib/supabase/server";
import { verifyPassword } from "@/lib/auth/password";
import { ADMIN_SESSION_COOKIE, createSessionToken, sessionCookieOptions } from "@/lib/auth/session";
import { adminLoginCompatSchema } from "@/lib/validation/admins";
import { writeAdminLog } from "@/lib/auth/admin-log";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = adminLoginCompatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Username or email and password are required." }, { status: 400 });
  }

  const login = parsed.data.login.trim();
  const password = parsed.data.password;

  let db;
  try {
    db = await createAdminDataClient();
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Database unavailable." },
      { status: 503 },
    );
  }

  // Match username OR email (case-insensitive).
  const byUsername = await db
    .from("admin_users")
    .select("id,username,email,password_hash,role")
    .ilike("username", login)
    .maybeSingle();

  let admin = byUsername.data;
  let error = byUsername.error;

  if (!admin && !error) {
    const byEmail = await db
      .from("admin_users")
      .select("id,username,email,password_hash,role")
      .ilike("email", login)
      .maybeSingle();
    admin = byEmail.data;
    error = byEmail.error;
  }

  if (error) {
    const hint = /admin_users|column|email|schema cache/i.test(error.message)
      ? " Apply migrations 009 and 010 for admin_users email support."
      : "";
    return NextResponse.json({ error: `Login failed.${hint}` }, { status: 503 });
  }

  if (!admin?.password_hash) {
    return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
  }

  const ok = await verifyPassword(password, admin.password_hash);
  if (!ok) {
    return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
  }

  const token = createSessionToken({
    id: admin.id,
    username: admin.username,
    role: admin.role ?? "admin",
  });

  await writeAdminLog({
    adminId: admin.id,
    action: "login",
    details: { username: admin.username, email: admin.email },
  });

  const response = NextResponse.json({
    ok: true,
    admin: { id: admin.id, username: admin.username, email: admin.email, role: admin.role },
  });
  response.cookies.set(ADMIN_SESSION_COOKIE, token, sessionCookieOptions());
  response.cookies.set("demo_admin", "", { httpOnly: true, path: "/", maxAge: 0 });
  return response;
}
