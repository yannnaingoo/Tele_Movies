import { getAdminSession } from "@/lib/auth/session";

/** True when the request has a valid password-auth admin session cookie. */
export async function requireAdmin(): Promise<boolean> {
  const session = await getAdminSession();
  return Boolean(session?.id);
}

export async function getCurrentAdmin() {
  return getAdminSession();
}
