import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient as createSupabaseJsClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import {
  isPlaceholderKey,
  isPlaceholderSupabaseUrl,
  resolveServerEnv,
} from "@/lib/env/server";

function readEnv(name: string): string | undefined {
  const fromProcess = process.env[name]?.trim();
  return fromProcess || undefined;
}

export const hasSupabaseConfig = () => {
  const url = readEnv("NEXT_PUBLIC_SUPABASE_URL");
  const anon = readEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  return Boolean(url && anon && !isPlaceholderSupabaseUrl(url) && !isPlaceholderKey(anon));
};

/** Async check that also reads Cloudflare Worker bindings. */
export async function hasSupabaseConfigAsync(): Promise<boolean> {
  if (hasSupabaseConfig()) return true;
  const url = await resolveServerEnv("NEXT_PUBLIC_SUPABASE_URL");
  const anon = await resolveServerEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  return Boolean(url && anon && !isPlaceholderSupabaseUrl(url) && !isPlaceholderKey(anon));
}

export async function createClient() {
  const url =
    (await resolveServerEnv("NEXT_PUBLIC_SUPABASE_URL")) || readEnv("NEXT_PUBLIC_SUPABASE_URL");
  const anon =
    (await resolveServerEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY")) ||
    readEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!url || !anon || isPlaceholderSupabaseUrl(url) || isPlaceholderKey(anon)) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (Coolify env or .env.local).",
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
    (await resolveServerEnv("NEXT_PUBLIC_SUPABASE_URL")) || readEnv("NEXT_PUBLIC_SUPABASE_URL");
  const key =
    (await resolveServerEnv("SUPABASE_SERVICE_ROLE_KEY")) || readEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || isPlaceholderSupabaseUrl(url) || !key || isPlaceholderKey(key)) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is missing at runtime. Set it as a server-only secret in Coolify (or Cloudflare Worker Runtime Secrets / .env.local). Never expose it as NEXT_PUBLIC_*.",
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
