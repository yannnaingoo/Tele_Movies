/** Shared hostname helpers for multi-domain Adsterra configs. */

export const DEFAULT_AD_DOMAIN = "default";

/** Built-in hosts shown in Admin → Ads even before any slots exist. */
export const KNOWN_AD_DOMAINS = ["sithuvps.store", "zenlamtuang.store"] as const;

function firstHost(raw?: string | null): string | null {
  if (!raw?.trim()) return null;
  return raw.split(",")[0]?.trim() || null;
}

export function normalizeHostname(raw?: string | null): string {
  const host = firstHost(raw)?.toLowerCase() ?? "";
  return host.replace(/^www\./, "").replace(/:\d+$/, "");
}

const DOMAIN_RE = /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/;

export function isAdDomainKey(value: string): boolean {
  return DOMAIN_RE.test(value) && value.includes(".");
}

/** Persistable ads-table key: `default` or a bare hostname. */
export function normalizeAdDomainKey(raw?: string | null): string {
  const host = normalizeHostname(raw);
  if (!host || host === DEFAULT_AD_DOMAIN) return DEFAULT_AD_DOMAIN;
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return DEFAULT_AD_DOMAIN;
  if (host.endsWith(".local") || host.endsWith(".internal")) return DEFAULT_AD_DOMAIN;
  return host;
}

/** Request hostname → ads lookup key (localhost / unknown preview → default). */
export function adsDomainFromHostname(hostname?: string | null): string {
  return normalizeAdDomainKey(hostname);
}

export function mergeAdDomainList(fromDb: Array<string | null | undefined>, extra: string[] = []): string[] {
  const set = new Set<string>([DEFAULT_AD_DOMAIN, ...KNOWN_AD_DOMAINS]);
  for (const value of [...fromDb, ...extra]) {
    const key = normalizeAdDomainKey(value);
    if (key === DEFAULT_AD_DOMAIN || isAdDomainKey(key)) set.add(key);
  }
  const rest = [...set].filter((d) => d !== DEFAULT_AD_DOMAIN).sort();
  return [DEFAULT_AD_DOMAIN, ...rest];
}
