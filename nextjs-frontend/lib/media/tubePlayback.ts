/**
 * Tube-provider helpers. Playback prefers native HLS/MP4 through /api/proxy-stream
 * so source-site iframe ads (preroll/popups) never execute.
 */

import { preferRedTubeStablePlayback } from "@/lib/media/redtube";
import { preferXVideosFamilyStablePlayback } from "@/lib/media/xvideos";

const EPORNER_HOST_RE = /(?:^|\.)eporner\.com$/i;
const EPORNER_ID_RE =
  /(?:\/embed\/|\/video-|\/hd-porn\/|\/video\/)(?<id>[a-zA-Z0-9]+)(?:\/|$|\?)/i;

export type TubeProvider = "redtube" | "xvideos" | "xnxx" | "eporner";

export type StableTubePlayback = {
  streamUrl: string | null;
  embedUrl: string | null;
  provider: TubeProvider | null;
  isStable: boolean;
};

const AD_TUBE_HOST_RE =
  /(?:^|\.)(?:xnxx|xvideos|redtube|eporner)\.com(?:\.br)?$/i;

/** Official tube embed/watch pages that inject third-party preroll and popups. */
export function isAdInjectingTubeUrl(value?: string | null): boolean {
  if (!value?.trim()) return false;
  try {
    const host = new URL(value.trim()).hostname.replace(/^www\./i, "").toLowerCase();
    if (host === "embed.redtube.com") return true;
    return AD_TUBE_HOST_RE.test(host);
  } catch {
    return /xnxx\.com|xvideos\.com|redtube\.com|eporner\.com/i.test(value);
  }
}

export function isEpornerUrl(value?: string | null): boolean {
  if (!value?.trim()) return false;
  try {
    return EPORNER_HOST_RE.test(new URL(value.trim()).hostname.replace(/^www\./i, ""));
  } catch {
    return /eporner\.com/i.test(value);
  }
}

export function extractEpornerId(...candidates: Array<string | null | undefined>): string | null {
  for (const candidate of candidates) {
    if (!candidate?.trim()) continue;
    const raw = candidate.trim();
    if (!isEpornerUrl(raw) && !/eporner/i.test(raw)) continue;
    const match = EPORNER_ID_RE.exec(raw);
    if (match?.groups?.id) return match.groups.id;
  }
  return null;
}

export function buildEpornerEmbedUrl(...candidates: Array<string | null | undefined>): string | null {
  for (const candidate of candidates) {
    if (!candidate?.trim()) continue;
    const raw = candidate.trim();
    if (/^[a-zA-Z0-9]+$/.test(raw)) return `https://www.eporner.com/embed/${raw}/`;
  }
  const id = extractEpornerId(...candidates);
  if (!id) return null;
  return `https://www.eporner.com/embed/${id}/`;
}

export function preferEpornerStablePlayback(input: {
  sourceUrl?: string | null;
  streamUrl?: string | null;
  embedUrl?: string | null;
}): { streamUrl: string | null; embedUrl: string | null; isEporner: boolean } {
  const related = [input.sourceUrl, input.streamUrl, input.embedUrl];
  const isEporner = related.some((value) => isEpornerUrl(value));
  if (!isEporner) {
    return {
      streamUrl: input.streamUrl ?? null,
      embedUrl: input.embedUrl ?? null,
      isEporner: false,
    };
  }

  const embedUrl =
    buildEpornerEmbedUrl(input.sourceUrl, input.embedUrl, input.streamUrl) ||
    (input.embedUrl?.includes("/embed/") ? input.embedUrl : null);

  return {
    streamUrl: input.streamUrl ?? null,
    embedUrl: embedUrl ?? input.embedUrl ?? null,
    isEporner: true,
  };
}

/**
 * Identify tube providers. Native HLS/MP4 is preferred at watch time;
 * `isStable` is always false so callers never force an ad-injecting iframe.
 */
export function preferStableTubePlayback(input: {
  sourceUrl?: string | null;
  streamUrl?: string | null;
  embedUrl?: string | null;
}): StableTubePlayback {
  const redtube = preferRedTubeStablePlayback(input);
  if (redtube.isRedTube) {
    return {
      streamUrl: redtube.streamUrl,
      embedUrl: redtube.embedUrl,
      provider: "redtube",
      isStable: false,
    };
  }

  const xv = preferXVideosFamilyStablePlayback(input);
  if (xv.isFamily) {
    const provider: TubeProvider = (() => {
      const hay = `${input.sourceUrl || ""} ${input.embedUrl || ""}`.toLowerCase();
      return hay.includes("xnxx") ? "xnxx" : "xvideos";
    })();
    return {
      streamUrl: xv.streamUrl,
      embedUrl: xv.embedUrl,
      provider,
      isStable: false,
    };
  }

  const eporner = preferEpornerStablePlayback(input);
  if (eporner.isEporner) {
    return {
      streamUrl: eporner.streamUrl,
      embedUrl: eporner.embedUrl,
      provider: "eporner",
      isStable: false,
    };
  }

  return {
    streamUrl: input.streamUrl ?? null,
    embedUrl: input.embedUrl ?? null,
    provider: null,
    isStable: false,
  };
}
