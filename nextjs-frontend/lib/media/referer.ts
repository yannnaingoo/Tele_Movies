/** Browser UA used when proxying remote media / fetching source pages. */
export const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

const BLOCKED_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1"]);

export function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (BLOCKED_HOSTS.has(host)) return true;
  if (host.endsWith(".local") || host.endsWith(".internal")) return true;
  if (/^(10\.|192\.168\.|169\.254\.)/.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return true;
  return false;
}

function originSlash(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}/`;
  } catch {
    return url.endsWith("/") ? url : `${url}/`;
  }
}

/**
 * Spoof a site Referer so hotlink-protected CDNs serve the full file
 * instead of a short teaser / 403.
 */
export function refererForMedia(mediaUrl: URL, preferred?: string | null): string {
  if (preferred) {
    try {
      const ref = new URL(preferred);
      if (["http:", "https:"].includes(ref.protocol) && !isPrivateHost(ref.hostname)) {
        return originSlash(ref.toString());
      }
    } catch {
      /* fall through */
    }
  }

  const host = mediaUrl.hostname.toLowerCase();

  if (host === "cdn.slotsgui.de" || host.endsWith(".slotsgui.de") || host.includes("slotsgui")) {
    return "https://mmallcar.com/";
  }
  if (host.includes("xvideos") || host.includes("xv-cdn") || /cdn77\.xvideos/i.test(host)) {
    return "https://www.xvideos.com/";
  }
  if (host.includes("xnxx") || host.includes("xnxcdn")) {
    return "https://www.xnxx.com/";
  }
  if (host.includes("redtube") || host.includes("redtubecdn") || host.includes("rttcdn")) {
    return "https://www.redtube.com/";
  }
  if (host.includes("eporner")) {
    return "https://www.eporner.com/";
  }
  if (host.endsWith("yametsanda.com") || host.includes("yametsanda")) {
    return "https://yametsanda.com/";
  }
  if (host.endsWith("mmallcar.com") || host.includes("mmallcar")) {
    return "https://mmallcar.com/";
  }

  return `${mediaUrl.protocol}//${mediaUrl.host}/`;
}

export function upstreamMediaHeaders(referer: string, range?: string | null): HeadersInit {
  const headers: Record<string, string> = {
    "User-Agent": BROWSER_UA,
    Accept: "*/*",
    Referer: referer,
    Origin: new URL(referer).origin,
    "Accept-Language": "en-US,en;q=0.9",
  };
  if (range) headers.Range = range;
  return headers;
}
