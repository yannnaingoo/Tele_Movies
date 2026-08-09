import * as cheerio from "cheerio";

export type DetectedSelectors = {
  listing: {
    item_selector: string;
    link_attr: string;
    url_regex: string | null;
    url_template: string | null;
    same_host_only: boolean;
    path_regex: string | null;
  };
  detail: {
    title_selector: string;
    title_attr: string | null;
    description_selector: string | null;
    description_attr: string | null;
    thumbnail_selector: string | null;
    thumbnail_attr: string | null;
    stream_selector: string | null;
    stream_attr: string | null;
    embed_selector: string | null;
    embed_attr: string | null;
  };
  fallbacks: {
    playback_heuristics: boolean;
    thumbnail_heuristics: boolean;
  };
};

export type AutoDetectResult = {
  url: string;
  base_url: string;
  listing_url: string;
  display_name: string;
  name: string;
  page_kind: "listing" | "detail" | "mixed";
  selectors: DetectedSelectors;
  sample_listing_urls: string[];
  confidence: Record<string, "high" | "medium" | "low">;
  notes: string;
};

const LISTING_CANDIDATES: Array<{
  selector: string;
  link_attr: string;
  score: (count: number, html: string) => number;
}> = [
  { selector: ".video-card[onclick], [onclick*='view?id=']", link_attr: "onclick", score: (n) => (n >= 3 ? 100 : n * 20) },
  { selector: "article a[href], h2 a[href], h3 a[href], .entry-title a[href], a[rel='bookmark']", link_attr: "href", score: (n) => (n >= 5 ? 90 : n * 12) },
  { selector: ".post a[href], .entry a[href], .card a[href]", link_attr: "href", score: (n) => (n >= 4 ? 70 : n * 10) },
  { selector: "a[href*='view?id='], a[href*='/watch'], a[href*='/video']", link_attr: "href", score: (n) => (n >= 3 ? 65 : n * 10) },
  { selector: "a[href]", link_attr: "href", score: (n) => Math.min(40, n) },
];

const TITLE_CANDIDATES: Array<{ selector: string; attr: string | null }> = [
  { selector: "h1.entry-title", attr: null },
  { selector: "h1.video-title, h2.video-title, .video-title", attr: null },
  { selector: "meta[property='og:title']", attr: "content" },
  { selector: "h1", attr: null },
];

const THUMB_CANDIDATES: Array<{ selector: string; attr: string }> = [
  { selector: "video[poster]", attr: "poster" },
  { selector: "meta[itemprop='thumbnailUrl']", attr: "content" },
  { selector: "meta[property='og:image']", attr: "content" },
  { selector: ".video-thumbnail img[src], img.wp-post-image[src]", attr: "src" },
];

const STREAM_CANDIDATES: Array<{ selector: string; attr: string }> = [
  { selector: "video[data-original-src]", attr: "data-original-src" },
  { selector: "video source[src]", attr: "src" },
  { selector: "video[src]", attr: "src" },
];

const EMBED_CANDIDATES: Array<{ selector: string; attr: string }> = [
  { selector: "iframe[src]", attr: "src" },
  { selector: "iframe[data-src]", attr: "data-src" },
];

function originOf(url: string): string {
  const parsed = new URL(url);
  return `${parsed.protocol}//${parsed.host}/`;
}

function slugFromHost(url: string): string {
  const host = new URL(url).hostname.replace(/^www\./, "");
  return host
    .split(".")
    .slice(0, -1)
    .join("-")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "source";
}

function firstMatch(
  $: cheerio.CheerioAPI,
  candidates: Array<{ selector: string; attr: string | null | string }>,
): { selector: string; attr: string | null } | null {
  for (const candidate of candidates) {
    const node = $(candidate.selector).first();
    if (!node.length) continue;
    if (candidate.attr) {
      const value = node.attr(candidate.attr);
      if (value && value.trim()) return { selector: candidate.selector, attr: candidate.attr };
    } else {
      const text = node.text().trim();
      if (text) return { selector: candidate.selector, attr: null };
    }
  }
  return null;
}

function analyzeListing($: cheerio.CheerioAPI, pageUrl: string) {
  const html = $.html();
  let best: {
    selector: string;
    link_attr: string;
    count: number;
    score: number;
  } | null = null;

  for (const candidate of LISTING_CANDIDATES) {
    const nodes = $(candidate.selector);
    const count = nodes.length;
    if (!count) continue;
    const score = candidate.score(count, html);
    if (!best || score > best.score) {
      best = { selector: candidate.selector, link_attr: candidate.link_attr, count, score };
    }
  }

  const listing = {
    item_selector: best?.selector ?? "a[href]",
    link_attr: best?.link_attr ?? "href",
    url_regex: null as string | null,
    url_template: null as string | null,
    same_host_only: true,
    path_regex: null as string | null,
  };

  const sample: string[] = [];
  const host = new URL(pageUrl).host;
  const numericPaths: string[] = [];
  let onclickHits = 0;

  if (best) {
    $(best.selector).each((_, el) => {
      const attr = best!.link_attr;
      const raw = ($(el).attr(attr) || "").trim();
      if (!raw) return;

      if (attr === "onclick") {
        const match = raw.match(/view\?id=(\d+)/i);
        if (match) {
          onclickHits += 1;
          const absolute = new URL(`view?id=${match[1]}`, pageUrl).toString();
          if (!sample.includes(absolute) && sample.length < 5) sample.push(absolute);
        }
        return;
      }

      try {
        const absolute = new URL(raw, pageUrl);
        if (absolute.host !== host) return;
        if (!sample.includes(absolute.toString()) && sample.length < 8) sample.push(absolute.toString());
        if (/^\/\d+\/?$/.test(absolute.pathname)) numericPaths.push(absolute.pathname);
      } catch {
        /* ignore bad urls */
      }
    });
  }

  if (onclickHits >= 2 || /view\?id=\d+/i.test(html)) {
    listing.url_regex = "view\\?id=(\\d+)";
    listing.url_template = "view?id={1}";
    if (!listing.item_selector.includes("onclick")) {
      listing.item_selector = ".video-card[onclick], [onclick*='view?id=']";
      listing.link_attr = "onclick";
    }
  }

  if (numericPaths.length >= 3) {
    listing.path_regex = "^/\\d+/?$";
  }

  return {
    listing,
    sample_listing_urls: sample,
    confidence: (best?.score ?? 0) >= 70 ? ("high" as const) : (best?.score ?? 0) >= 40 ? ("medium" as const) : ("low" as const),
  };
}

function analyzeDetail($: cheerio.CheerioAPI) {
  const title = firstMatch($, TITLE_CANDIDATES) ?? { selector: "h1", attr: null };
  const description = firstMatch($, [
    { selector: "meta[name=description]", attr: "content" },
    { selector: "meta[property='og:description']", attr: "content" },
  ]);
  const thumbnail = firstMatch($, THUMB_CANDIDATES);
  const stream = firstMatch($, STREAM_CANDIDATES);
  const embed = firstMatch($, EMBED_CANDIDATES);

  const hasPlayback = Boolean(stream || embed || /\.mp4|\.m3u8/i.test($.html()));
  const confidence = hasPlayback && title ? ("high" as const) : title ? ("medium" as const) : ("low" as const);

  return {
    detail: {
      title_selector: title.selector,
      title_attr: title.attr,
      description_selector: description?.selector ?? "meta[name=description]",
      description_attr: description?.attr ?? "content",
      thumbnail_selector: thumbnail?.selector ?? "meta[property='og:image']",
      thumbnail_attr: thumbnail?.attr ?? "content",
      stream_selector: stream?.selector ?? "video[data-original-src], video source[src], video[src]",
      stream_attr: stream?.attr ?? "src",
      embed_selector: embed?.selector ?? "iframe[src]",
      embed_attr: embed?.attr ?? "src",
    },
    confidence,
    looksLikeDetail: Boolean($("video").length || $("iframe[src]").length || /\.mp4|\.m3u8/i.test($.html())),
  };
}

async function fetchHtml(url: string): Promise<string> {
  const response = await fetch(url, {
    redirect: "follow",
    headers: {
      "User-Agent": "LicensedVideoPublisher/1.0 (+auto-detect)",
      Accept: "text/html,application/xhtml+xml",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`Failed to fetch URL (${response.status})`);
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/html") && !contentType.includes("application/xhtml")) {
    // Still try — some servers omit content-type
  }
  return response.text();
}

export async function autoDetectFromUrl(inputUrl: string): Promise<AutoDetectResult> {
  const url = new URL(inputUrl).toString();
  if (!url.startsWith("https://")) throw new Error("Only https URLs are allowed");

  const html = await fetchHtml(url);
  const $ = cheerio.load(html);
  const listingAnalysis = analyzeListing($, url);
  const detailAnalysis = analyzeDetail($);

  let page_kind: AutoDetectResult["page_kind"] = "mixed";
  if (detailAnalysis.looksLikeDetail && listingAnalysis.sample_listing_urls.length < 3) page_kind = "detail";
  else if (listingAnalysis.sample_listing_urls.length >= 3) page_kind = "listing";

  // If this looks like a listing page, probe the first sample detail URL for better detail selectors.
  let detail = detailAnalysis.detail;
  let detailConfidence = detailAnalysis.confidence;
  if (page_kind === "listing" && listingAnalysis.sample_listing_urls[0]) {
    try {
      const detailHtml = await fetchHtml(listingAnalysis.sample_listing_urls[0]);
      const detail$ = cheerio.load(detailHtml);
      const probed = analyzeDetail(detail$);
      detail = probed.detail;
      detailConfidence = probed.confidence;
    } catch {
      /* keep listing-page guesses */
    }
  }

  const siteTitle =
    $("meta[property='og:site_name']").attr("content") ||
    $("title").first().text().split(/[|\-–]/)[0]?.trim() ||
    new URL(url).hostname;

  const selectors: DetectedSelectors = {
    listing: listingAnalysis.listing,
    detail,
    fallbacks: { playback_heuristics: true, thumbnail_heuristics: true },
  };

  return {
    url,
    base_url: originOf(url),
    listing_url: page_kind === "detail" ? originOf(url) : url,
    display_name: siteTitle.slice(0, 120),
    name: slugFromHost(url),
    page_kind,
    selectors,
    sample_listing_urls: listingAnalysis.sample_listing_urls,
    confidence: {
      listing: listingAnalysis.confidence,
      detail: detailConfidence,
      title: detail.title_selector ? "high" : "low",
      thumbnail: detail.thumbnail_selector?.includes("og:image") ? "medium" : "high",
      stream: detailConfidence,
    },
    notes: `Auto-detected from ${url} (${page_kind}). Review selectors before enabling.`,
  };
}
