/**
 * Unified stable-embed preference for tube providers.
 * Avoids signed CDN streams that break via server-side proxy (DNS/hotlink/expiry).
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
    streamUrl: null,
    embedUrl: embedUrl ?? input.embedUrl ?? null,
    isEporner: true,
  };
}

/** Prefer non-expiring official embeds for all supported tube providers. */
export function preferStableTubePlayback(input: {
  sourceUrl?: string | null;
  streamUrl?: string | null;
  embedUrl?: string | null;
}): StableTubePlayback {
  const redtube = preferRedTubeStablePlayback(input);
  if (redtube.isRedTube) {
    return {
      streamUrl: null,
      embedUrl: redtube.embedUrl,
      provider: "redtube",
      isStable: Boolean(redtube.embedUrl),
    };
  }

  const xv = preferXVideosFamilyStablePlayback(input);
  if (xv.isFamily) {
    const provider: TubeProvider = (() => {
      const hay = `${input.sourceUrl || ""} ${input.embedUrl || ""}`.toLowerCase();
      return hay.includes("xnxx") ? "xnxx" : "xvideos";
    })();
    return {
      streamUrl: null,
      embedUrl: xv.embedUrl,
      provider,
      isStable: Boolean(xv.embedUrl),
    };
  }

  const eporner = preferEpornerStablePlayback(input);
  if (eporner.isEporner) {
    return {
      streamUrl: null,
      embedUrl: eporner.embedUrl,
      provider: "eporner",
      isStable: Boolean(eporner.embedUrl),
    };
  }

  return {
    streamUrl: input.streamUrl ?? null,
    embedUrl: input.embedUrl ?? null,
    provider: null,
    isStable: false,
  };
}
