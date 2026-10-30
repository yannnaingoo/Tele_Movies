import { createClient, hasSupabaseConfigAsync } from "@/lib/supabase/server";
import {
  adsDomainFromHostname,
  DEFAULT_AD_DOMAIN,
  normalizeAdDomainKey,
} from "@/lib/ads/domain";

export type PublicAdSlot = {
  id: string;
  placement: string;
  code: string;
  display_order: number;
  click_threshold?: number | null;
  domain?: string | null;
};

function missingColumn(message: string | undefined, column: string): boolean {
  if (!message) return false;
  return (
    new RegExp(`\\b${column}\\b`, "i").test(message) &&
    /does not exist|schema cache|could not find/i.test(message)
  );
}

/** Prefer host-specific slots per placement; otherwise use `default`. */
export function resolveAdsForDomain(
  rows: PublicAdSlot[],
  hostname?: string | null,
): PublicAdSlot[] {
  const domain = adsDomainFromHostname(hostname);
  const keyed = rows.map((row) => ({
    ...row,
    domain: row.domain ? normalizeAdDomainKey(row.domain) : DEFAULT_AD_DOMAIN,
  }));

  const byPlacement = new Map<string, PublicAdSlot[]>();
  for (const row of keyed) {
    const list = byPlacement.get(row.placement) ?? [];
    list.push(row);
    byPlacement.set(row.placement, list);
  }

  const out: PublicAdSlot[] = [];
  for (const list of byPlacement.values()) {
    const hostSpecific =
      domain === DEFAULT_AD_DOMAIN ? [] : list.filter((row) => row.domain === domain);
    const picked =
      hostSpecific.length > 0
        ? hostSpecific
        : list.filter((row) => row.domain === DEFAULT_AD_DOMAIN);
    out.push(...picked);
  }

  return out.sort((a, b) => a.display_order - b.display_order);
}

export async function loadEnabledAds(options: {
  hostname?: string | null;
  placements: string[];
}): Promise<PublicAdSlot[]> {
  if (!(await hasSupabaseConfigAsync())) return [];

  const supabase = await createClient();
  const domain = adsDomainFromHostname(options.hostname);
  const domainFilter =
    domain === DEFAULT_AD_DOMAIN ? [DEFAULT_AD_DOMAIN] : [domain, DEFAULT_AD_DOMAIN];

  const run = async (select: string, filterDomains: string[] | null) => {
    let query = supabase
      .from("ad_slots")
      .select(select)
      .eq("enabled", true)
      .in("placement", options.placements);
    if (filterDomains) query = query.in("domain", filterDomains);
    return query;
  };

  let useDomain = true;
  let useThreshold = true;
  let result = await run("id,placement,code,display_order,click_threshold,domain", domainFilter);

  if (result.error && missingColumn(result.error.message, "domain")) {
    useDomain = false;
    result = await run("id,placement,code,display_order,click_threshold", null);
  }

  if (result.error && missingColumn(result.error.message, "click_threshold")) {
    useThreshold = false;
    result = await run(
      useDomain ? "id,placement,code,display_order,domain" : "id,placement,code,display_order",
      useDomain ? domainFilter : null,
    );
  }

  if (result.error) {
    console.error("loadEnabledAds", result.error.message);
    return [];
  }

  const rows = ((result.data ?? []) as unknown as PublicAdSlot[]).map((row) =>
    useThreshold ? row : { ...row, click_threshold: 3 },
  );

  if (!useDomain) return rows;
  return resolveAdsForDomain(rows, options.hostname);
}
