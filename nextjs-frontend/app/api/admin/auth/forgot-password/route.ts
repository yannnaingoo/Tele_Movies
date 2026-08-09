import { createHash, randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { mailConfigured, sendMail } from "@/lib/auth/mail";
import { createAdminDataClient } from "@/lib/supabase/server";
import { forgotPasswordSchema } from "@/lib/validation/admins";

export const runtime = "nodejs";

const RESET_TTL_MS = 60 * 60 * 1000; // 1 hour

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

  const parsed = forgotPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }

  // Always return a generic success message to avoid account enumeration.
  const generic = {
    ok: true,
    message: "If that email belongs to an admin account, a reset link has been sent.",
  };

  if (!mailConfigured()) {
    return NextResponse.json(
      {
        error: "Email is not configured. Set SMTP_USER and SMTP_PASS (Gmail App Password) in .env.local.",
      },
      { status: 503 },
    );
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

  const { data: admin } = await db
    .from("admin_users")
    .select("id,email,username")
    .ilike("email", parsed.data.email)
    .maybeSingle();

  if (!admin) {
    return NextResponse.json(generic);
  }

  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expires = new Date(Date.now() + RESET_TTL_MS).toISOString();

  const { error: updateError } = await db
    .from("admin_users")
    .update({ reset_token: tokenHash, reset_token_expires: expires })
    .eq("id", admin.id);

  if (updateError) {
    return NextResponse.json(
      {
        error: updateError.message.includes("reset_token")
          ? "Apply supabase/migrations/010_admin_email_reset.sql first."
          : updateError.message,
      },
      { status: 503 },
    );
  }

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  const resetUrl = `${siteUrl}/admin/reset-password?token=${rawToken}`;

  try {
    await sendMail({
      to: admin.email,
      subject: "Admin password reset",
      text: [
        `Hi ${admin.username},`,
        "",
        "We received a request to reset your admin password.",
        `Open this link within 1 hour to choose a new password:`,
        resetUrl,
        "",
        "If you did not request this, you can ignore this email.",
      ].join("\n"),
      html: `<p>Hi <b>${admin.username}</b>,</p>
<p>We received a request to reset your admin password.</p>
<p><a href="${resetUrl}">Reset your password</a> (expires in 1 hour)</p>
<p>If you did not request this, you can ignore this email.</p>`,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to send reset email." },
      { status: 503 },
    );
  }

  return NextResponse.json(generic);
}
