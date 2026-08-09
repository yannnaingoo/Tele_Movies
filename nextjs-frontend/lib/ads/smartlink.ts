/** Helpers for Adsterra smartlink → invisible player click interceptor. */

export const DEFAULT_SMARTLINK_CLICKS = 3;
export const MIN_SMARTLINK_CLICKS = 1;
export const MAX_SMARTLINK_CLICKS = 10;

/** Pull the first absolute https URL from a smartlink snippet (raw URL or HTML). */
export function extractSmartlinkUrl(code?: string | null): string | null {
  if (!code?.trim()) return null;
  const raw = code.trim();

  try {
    const direct = new URL(raw);
    if (direct.protocol === "https:") return direct.toString();
  } catch {
    /* not a bare URL */
  }

  const hrefMatch =
    /(?:href|src)\s*=\s*["'](https:\/\/[^"']+)["']/i.exec(raw) ||
    /(https:\/\/[^\s"'<>]+)/i.exec(raw);
  if (!hrefMatch?.[1]) return null;

  try {
    const parsed = new URL(hrefMatch[1].replace(/[),.;]+$/, ""));
    if (parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function clampSmartlinkClicks(value?: number | null): number {
  const n = Number.isFinite(value) ? Math.floor(Number(value)) : DEFAULT_SMARTLINK_CLICKS;
  return Math.min(MAX_SMARTLINK_CLICKS, Math.max(MIN_SMARTLINK_CLICKS, n || DEFAULT_SMARTLINK_CLICKS));
}

export type SmartlinkConfig = {
  url: string;
  clickThreshold: number;
};

export function resolveSmartlinkConfig(
  ads: Array<{
    placement: string;
    code: string;
    display_order?: number;
    click_threshold?: number | null;
  }>,
): SmartlinkConfig | null {
  const pick = [...ads]
    .filter((ad) => ad.placement === "smartlink")
    .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))[0];
  if (!pick) return null;
  const url = extractSmartlinkUrl(pick.code);
  if (!url) return null;
  return {
    url,
    clickThreshold: clampSmartlinkClicks(pick.click_threshold),
  };
}
