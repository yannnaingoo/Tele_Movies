/**
 * Server env helpers. Prefer process.env; on Cloudflare Workers also read bindings.
 * Never import this module from client components.
 */

function readProcessEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value || undefined;
}

export async function resolveServerEnv(name: string): Promise<string | undefined> {
  const direct = readProcessEnv(name);
  if (direct) return direct;
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const ctx = await getCloudflareContext({ async: true });
    const value = (ctx?.env as Record<string, unknown> | undefined)?.[name];
    if (typeof value === "string" && value.trim()) return value.trim();
  } catch {
    // Local Next.js / Coolify Node runtime
  }
  return undefined;
}

export function isPlaceholderSupabaseUrl(url: string | undefined): boolean {
  if (!url) return true;
  return url.includes("your-project") || url.includes("example.supabase");
}

export function isPlaceholderKey(value: string | undefined): boolean {
  if (!value) return true;
  return (
    value === "your-anon-key" ||
    value === "your-service-role-key" ||
    value.startsWith("replace-with")
  );
}

/** Secret required to create the first admin when admin_users is empty. */
export async function resolveAdminBootstrapSecret(): Promise<string | undefined> {
  return (
    (await resolveServerEnv("ADMIN_BOOTSTRAP_SECRET")) ||
    (await resolveServerEnv("ADMIN_SESSION_SECRET"))
  );
}
