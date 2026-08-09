/**
 * HTTP/cheerio title scrape for mmallcar.com (Cloudflare-safe — no Playwright).
 * Used by Admin → Telegram Titles → Sync.
 */

import * as cheerio from "cheerio";

const SOURCE_URL = "https://mmallcar.com/";
const MYANMAR_RE = /[\u1000-\u109F]/;
const SKIP_TITLES = new Set([
  "mmallcar",
  "vpn ပိတ်ပါ",
  "ကြည့်ရှုရန် နှိပ်ပါ",
  "အမျိုးအစားရွေးချယ်ရန်",
]);

export type MmallcarScrapeResult = {
  titles: string[];
  pagesVisited: number;
  sourceUrl: string;
  durationMs: number;
};

function normalizeTitle(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

function isUsableBurmeseTitle(title: string): boolean {
  if (!title || title.length < 2 || title.length > 500) return false;
  if (!MYANMAR_RE.test(title)) return false;
  if (SKIP_TITLES.has(title.toLowerCase())) return false;
  if (/\(\s*[\d,]+\s*\)\s*$/.test(title) && title.length < 40) return false;
  return true;
}

function collectTitlesFromHtml(html: string): string[] {
  const $ = cheerio.load(html);
  const texts: string[] = [];
  const selectors = [
    ".video-card h3",
    ".video-card .video-title",
    ".video-card h2",
    "h3.video-title",
    ".grid h3",
    "article h3",
    "a h3",
    "h3",
  ];
  for (const selector of selectors) {
    $(selector).each((_, el) => {
      const text = normalizeTitle($(el).text() || "");
      if (text) texts.push(text);
    });
  }
  return texts;
}

/**
 * Fetch mmallcar listing HTML and extract Burmese titles (serverless-safe).
 */
export async function scrapeMmallcarTitles(options?: {
  maxRounds?: number;
  timeoutMs?: number;
}): Promise<MmallcarScrapeResult> {
  const started = Date.now();
  const timeoutMs = options?.timeoutMs ?? 45_000;
  void options?.maxRounds;

  const response = await fetch(SOURCE_URL, {
    method: "GET",
    redirect: "follow",
    cache: "no-store",
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "my-MM,my;q=0.9,en;q=0.8",
      Cookie: "adult_consent=accepted",
    },
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    throw new Error(`mmallcar.com returned HTTP ${response.status}`);
  }

  const html = await response.text();
  const seen = new Set<string>();
  for (const raw of collectTitlesFromHtml(html)) {
    const title = normalizeTitle(raw);
    if (!isUsableBurmeseTitle(title)) continue;
    seen.add(title);
  }

  return {
    titles: [...seen],
    pagesVisited: 1,
    sourceUrl: SOURCE_URL,
    durationMs: Date.now() - started,
  };
}
