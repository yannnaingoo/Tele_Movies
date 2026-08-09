/** Stable RedTube embed helper — prefer this over signed CDN stream URLs. */

const REDTUBE_HOST_RE = /(?:^|\.)redtube\.com(?:\.br)?$/i;
const REDTUBE_CDN_HOST_RE = /(?:^|\.)(?:rdtcdn|redtubecdn|rttcdn)\.com$/i;
const PATH_ID_RE = /\/(?<id>\d+)\/?(?:$|[?#])/;

export function isRedTubeHost(hostname: string): boolean {
  const host = hostname.replace(/^www\./i, "").toLowerCase();
  return REDTUBE_HOST_RE.test(host) || host === "embed.redtube.com";
}

export function isRedTubeUrl(value?: string | null): boolean {
  if (!value?.trim()) return false;
  try {
    const url = new URL(value.trim());
    return isRedTubeHost(url.hostname);
  } catch {
    return /redtube\.com/i.test(value);
  }
}

/** Signed RedTube CDN links expire and eventually black-screen in <video>. */
export function isRedTubeCdnStream(value?: string | null): boolean {
  if (!value?.trim()) return false;
  try {
    const host = new URL(value.trim()).hostname.toLowerCase();
    return REDTUBE_CDN_HOST_RE.test(host) || host.includes("rdtcdn") || host.includes("redtubecdn");
  } catch {
    return /rdtcdn|redtubecdn|rttcdn/i.test(value);
  }
}

export function extractRedTubeId(...candidates: Array<string | null | undefined>): string | null {
  for (const candidate of candidates) {
    if (!candidate?.trim()) continue;
    const raw = candidate.trim();
    try {
      const url = new URL(raw);
      if (!isRedTubeHost(url.hostname) && !isRedTubeCdnStream(raw)) {
        // Still try id= on odd absolute URLs that mention redtube elsewhere.
        if (!/redtube/i.test(raw)) continue;
      }
      const fromQuery = url.searchParams.get("id");
      if (fromQuery && /^\d+$/.test(fromQuery)) return fromQuery;

      const path = url.pathname;
      // /player/?id= handled via query; path ids: /38864951
      const pathMatch = PATH_ID_RE.exec(`${path}${url.search}`);
      if (pathMatch?.groups?.id) return pathMatch.groups.id;
      const segments = path.split("/").filter(Boolean);
      const last = segments[segments.length - 1];
      if (last && /^\d+$/.test(last)) return last;
    } catch {
      const loose = /(?:id=|redtube\.com\/)(\d+)/i.exec(raw);
      if (loose?.[1]) return loose[1];
    }
  }
  return null;
}

/** Canonical non-expiring embed used by RedTube's official player iframe. */
export function buildRedTubeEmbedUrl(idOrUrl: string): string | null {
  const id = /^\d+$/.test(idOrUrl.trim()) ? idOrUrl.trim() : extractRedTubeId(idOrUrl);
  if (!id) return null;
  return `https://embed.redtube.com/?id=${id}`;
}

export function normalizeRedTubeEmbedUrl(value?: string | null): string | null {
  if (!value?.trim()) return null;
  return buildRedTubeEmbedUrl(value) || value.trim();
}

/**
 * For RedTube sources, never trust stored/extracted CDN streams.
 * Always return a stable embed URL when the video id can be parsed.
 */
export function preferRedTubeStablePlayback(input: {
  sourceUrl?: string | null;
  streamUrl?: string | null;
  embedUrl?: string | null;
}): { streamUrl: string | null; embedUrl: string | null; isRedTube: boolean } {
  const related = [input.sourceUrl, input.streamUrl, input.embedUrl];
  const isRedTube =
    related.some((value) => isRedTubeUrl(value)) || related.some((value) => isRedTubeCdnStream(value));

  if (!isRedTube) {
    return {
      streamUrl: input.streamUrl ?? null,
      embedUrl: input.embedUrl ?? null,
      isRedTube: false,
    };
  }

  const id = extractRedTubeId(input.sourceUrl, input.embedUrl, input.streamUrl);
  const embedUrl = id ? buildRedTubeEmbedUrl(id) : normalizeRedTubeEmbedUrl(input.embedUrl);

  return {
    // Drop expiring CDN / page-extracted MP4–HLS for RedTube playback.
    streamUrl: null,
    embedUrl: embedUrl ?? input.embedUrl ?? null,
    isRedTube: true,
  };
}
