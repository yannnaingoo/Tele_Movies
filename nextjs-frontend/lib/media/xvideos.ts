/** XVideos / XNXX stable embed helpers (prefer over signed CDN streams). */

const XVIDEOS_HOST_RE = /(?:^|\.)xvideos\.com$/i;
const XNXX_HOST_RE = /(?:^|\.)xnxx\.com$/i;
const XVIDEOS_CDN_RE = /xvideos-cdn|xv-cdn|cdn77\.xvideos/i;
const XNXX_CDN_RE = /xnxx-cdn|xnxcdn/i;

/** New + legacy XVideos ids: video.uctiech4eff / video.12345678 / embedframe/… */
const XVIDEOS_ID_RE =
  /(?:\/(?:embedframe|embed)\/|\/video\.|\/video)(?<id>[a-z0-9]+)(?:\/|$|\?)/i;
const XNXX_ID_RE =
  /(?:\/(?:embedframe|embed)\/|\/video-)(?<id>[a-z0-9]+)(?:\/|$|\?)/i;

export function isXVideosUrl(value?: string | null): boolean {
  if (!value?.trim()) return false;
  try {
    return XVIDEOS_HOST_RE.test(new URL(value.trim()).hostname.replace(/^www\./i, ""));
  } catch {
    return /xvideos\.com/i.test(value);
  }
}

export function isXnxxUrl(value?: string | null): boolean {
  if (!value?.trim()) return false;
  try {
    return XNXX_HOST_RE.test(new URL(value.trim()).hostname.replace(/^www\./i, ""));
  } catch {
    return /xnxx\.com/i.test(value);
  }
}

export function isXVideosFamilyUrl(value?: string | null): boolean {
  return isXVideosUrl(value) || isXnxxUrl(value);
}

export function isXVideosFamilyCdn(value?: string | null): boolean {
  if (!value?.trim()) return false;
  return XVIDEOS_CDN_RE.test(value) || XNXX_CDN_RE.test(value);
}

export function extractXVideosFamilyId(
  ...candidates: Array<string | null | undefined>
): { site: "xvideos" | "xnxx"; id: string } | null {
  for (const candidate of candidates) {
    if (!candidate?.trim()) continue;
    const raw = candidate.trim();
    const site: "xvideos" | "xnxx" | null = isXVideosUrl(raw)
      ? "xvideos"
      : isXnxxUrl(raw)
        ? "xnxx"
        : /xvideos/i.test(raw)
          ? "xvideos"
          : /xnxx/i.test(raw)
            ? "xnxx"
            : null;
    if (!site) continue;
    const re = site === "xvideos" ? XVIDEOS_ID_RE : XNXX_ID_RE;
    const match = re.exec(raw);
    if (match?.groups?.id) return { site, id: match.groups.id.toLowerCase() };
  }
  return null;
}

export function buildXVideosFamilyEmbedUrl(
  ...candidates: Array<string | null | undefined>
): string | null {
  const parsed = extractXVideosFamilyId(...candidates);
  if (!parsed) return null;
  if (parsed.site === "xvideos") {
    return `https://www.xvideos.com/embedframe/${parsed.id}`;
  }
  return `https://www.xnxx.com/embedframe/${parsed.id}`;
}

/**
 * Prefer official embedframe as a *metadata* fallback. Native HLS/MP4 from the
 * watch page is used for playback so embed ads never load.
 */
export function preferXVideosFamilyStablePlayback(input: {
  sourceUrl?: string | null;
  streamUrl?: string | null;
  embedUrl?: string | null;
}): { streamUrl: string | null; embedUrl: string | null; isFamily: boolean } {
  const related = [input.sourceUrl, input.streamUrl, input.embedUrl];
  const isFamily =
    related.some((v) => isXVideosFamilyUrl(v)) || related.some((v) => isXVideosFamilyCdn(v));

  if (!isFamily) {
    return {
      streamUrl: input.streamUrl ?? null,
      embedUrl: input.embedUrl ?? null,
      isFamily: false,
    };
  }

  const embedUrl =
    buildXVideosFamilyEmbedUrl(input.sourceUrl, input.embedUrl, input.streamUrl) ||
    (input.embedUrl?.includes("embedframe") ? input.embedUrl : null);

  return {
    streamUrl: input.streamUrl ?? null,
    embedUrl: embedUrl ?? input.embedUrl ?? null,
    isFamily: true,
  };
}
