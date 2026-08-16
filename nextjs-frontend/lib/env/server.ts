/**
 * Server env helpers. Prefer process.env; on Cloudflare Workers also read bindings.
 * Never import this module from client components.
 */

function readProcessEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value || undefined;
}

/** True while `next build` / export is collecting page data (Coolify/Nixpacks). */
function isNextBuildPhase(): boolean {
  const phase = process.env.NEXT_PHASE;
  return phase === "phase-production-build" || phase === "phase-export";
}

export async function resolveServerEnv(name: string): Promise<string | undefined> {
  const direct = readProcessEnv(name);
  if (direct) return direct;

  // Never spawn Wrangler/miniflare during Docker/Nixpacks builds — causes OOM / exit 255.
  if (isNextBuildPhase()) return undefined;

  // Plain Node runtime (Coolify): env vars come from process.env only.
  if (process.env.NEXT_RUNTIME === "nodejs" && !process.env.CF_PAGES) {
    return undefined;
  }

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
