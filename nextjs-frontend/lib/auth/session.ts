import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

export const ADMIN_SESSION_COOKIE = "admin_session";
const SESSION_DAYS = 7;

export type AdminSession = {
  id: string;
  username: string;
  role: string;
  exp: number;
};

function sessionSecret(): string {
  const secret = process.env.ADMIN_SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw new Error("Set ADMIN_SESSION_SECRET (or SUPABASE_SERVICE_ROLE_KEY) for admin sessions.");
  }
  return secret;
}

function sign(payloadB64: string): string {
  return createHmac("sha256", sessionSecret()).update(payloadB64).digest("base64url");
}

export function createSessionToken(admin: { id: string; username: string; role: string }): string {
  const payload: AdminSession = {
    id: admin.id,
    username: admin.username,
    role: admin.role,
    exp: Math.floor(Date.now() / 1000) + SESSION_DAYS * 24 * 60 * 60,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${payloadB64}.${sign(payloadB64)}`;
}

export function parseSessionToken(token: string | undefined | null): AdminSession | null {
  if (!token) return null;
  const [payloadB64, signature] = token.split(".");
  if (!payloadB64 || !signature) return null;
  let expected: string;
  try {
    expected = sign(payloadB64);
  } catch {
    return null;
  }
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as AdminSession;
    if (!payload?.id || !payload?.username || !payload?.exp) return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const cookieStore = await cookies();
  return parseSessionToken(cookieStore.get(ADMIN_SESSION_COOKIE)?.value);
}

/**
 * Use Secure cookies only on HTTPS.
 * Coolify preview domains (http://*.sslip.io) run NODE_ENV=production but are HTTP —
 * Secure cookies are silently dropped by the browser, which breaks admin login.
 */
function cookieSecure(): boolean {
  const override = process.env.ADMIN_COOKIE_SECURE?.trim().toLowerCase();
  if (override === "true" || override === "1" || override === "yes") return true;
  if (override === "false" || override === "0" || override === "no") return false;

  const site = (
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.TELEGRAM_SITE_URL ||
    ""
  ).trim();
  if (/^https:\/\//i.test(site)) return true;
  if (/^http:\/\//i.test(site)) return false;

  // No site URL configured: keep previous production default.
  return process.env.NODE_ENV === "production";
}

export function sessionCookieOptions(maxAgeSeconds = SESSION_DAYS * 24 * 60 * 60) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: cookieSecure(),
    path: "/",
    maxAge: maxAgeSeconds,
  };
}
