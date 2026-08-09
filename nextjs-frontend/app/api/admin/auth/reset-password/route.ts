import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { hashPassword } from "@/lib/auth/password";
import { createAdminDataClient } from "@/lib/supabase/server";
import { resetPasswordSchema } from "@/lib/validation/admins";

export const runtime = "nodejs";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = resetPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid reset request. Use a strong password (8+ chars)." }, { status: 400 });
  }

  let db;
  try {
    db = await createAdminDataClient();
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Database unavailable." },
      { status: 503 },
    );
  }

  const tokenHash = hashToken(parsed.data.token);
  const { data: admin, error } = await db
    .from("admin_users")
    .select("id,reset_token_expires")
    .eq("reset_token", tokenHash)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      {
        error: /reset_token/i.test(error.message)
          ? "Apply supabase/migrations/010_admin_email_reset.sql first."
          : error.message,
      },
      { status: 503 },
    );
  }

  if (!admin?.reset_token_expires) {
    return NextResponse.json({ error: "Invalid or expired reset link." }, { status: 400 });
  }

  if (new Date(admin.reset_token_expires).getTime() < Date.now()) {
    return NextResponse.json({ error: "This reset link has expired. Request a new one." }, { status: 400 });
  }

  const password_hash = await hashPassword(parsed.data.password);
  const { error: updateError } = await db
    .from("admin_users")
    .update({
      password_hash,
      reset_token: null,
      reset_token_expires: null,
    })
    .eq("id", admin.id);

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, message: "Password updated. You can sign in now." });
}
