import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient as createSupabaseJsClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

function readEnv(name: string): string | undefined {
  const fromProcess = process.env[name]?.trim();
  if (fromProcess) return fromProcess;
  return undefined;
}

/** Prefer process.env; fall back to Cloudflare Worker bindings when present. */
async function resolveEnv(name: string): Promise<string | undefined> {
  const direct = readEnv(name);
  if (direct) return direct;
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const ctx = await getCloudflareContext({ async: true });
    const value = (ctx?.env as Record<string, unknown> | undefined)?.[name];
    if (typeof value === "string" && value.trim()) return value.trim();
  } catch {
    // Local Next.js / non-Cloudflare runtimes
  }
  return undefined;
}

export const hasSupabaseConfig = () => {
  const url = readEnv("NEXT_PUBLIC_SUPABASE_URL");
  const anon = readEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  return Boolean(url && anon && !url.includes("your-project") && anon !== "your-anon-key");
};

/** Async check that also reads Cloudflare Worker bindings. */
export async function hasSupabaseConfigAsync(): Promise<boolean> {
  if (hasSupabaseConfig()) return true;
  const url = await resolveEnv("NEXT_PUBLIC_SUPABASE_URL");
  const anon = await resolveEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  return Boolean(url && anon && !url.includes("your-project") && anon !== "your-anon-key");
}

export async function createClient() {
  const url = (await resolveEnv("NEXT_PUBLIC_SUPABASE_URL")) || readEnv("NEXT_PUBLIC_SUPABASE_URL");
  const anon = (await resolveEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY")) || readEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!url || !anon) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    );
  }
  const cookieStore = await cookies();
  return createServerClient(url, anon, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (items: { name: string; value: string; options: CookieOptions }[]) => {
        try {
          items.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          /* ignore */
        }
      },
    },
  });
}

/** Bypasses RLS for trusted server-side admin routes. Never use the anon key here. */
export async function createServiceClient() {
  const url =
    (await resolveEnv("NEXT_PUBLIC_SUPABASE_URL")) || readEnv("NEXT_PUBLIC_SUPABASE_URL");
  const key =
    (await resolveEnv("SUPABASE_SERVICE_ROLE_KEY")) || readEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is missing at runtime. In Cloudflare, set it under Worker Settings → Variables and Secrets (Runtime), not only Build variables. Locally set it in .env.local.",
    );
  }
  return createSupabaseJsClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Admin/data APIs must use the service role so inserts (e.g. first admin) bypass RLS.
 * Do not fall back to the anon client — that causes "violates row-level security policy".
 */
export async function createAdminDataClient() {
  return createServiceClient();
}
