/** Env fallbacks for Adsterra smartlink URLs when a domain has no DB slot. */

import { normalizeHostname } from "@/lib/ads/domain";

export { normalizeHostname } from "@/lib/ads/domain";

function envUrl(name: string): string | null {
  const value = process.env[name]?.trim();
  return value || null;
}

/**
 * Map public hostnames to per-domain Adsterra smartlink env vars.
 * `www.` is stripped before lookup.
 */
const DOMAIN_SMARTLINK_ENV: Record<string, string> = {
  "sithuvps.store": "NEXT_PUBLIC_ADSTERRA_SMARTLINK_SITHUVPS",
  "zenlamtuang.store": "NEXT_PUBLIC_ADSTERRA_SMARTLINK_ZENLAMTUANG",
};

export function resolveDownloadSmartlink(hostname?: string | null): string | null {
  const host = normalizeHostname(hostname);
  if (host) {
    const envName = DOMAIN_SMARTLINK_ENV[host];
    if (envName) {
      const mapped = envUrl(envName);
      if (mapped) return mapped;
    }
  }
  return envUrl("NEXT_PUBLIC_ADSTERRA_SMARTLINK");
}
