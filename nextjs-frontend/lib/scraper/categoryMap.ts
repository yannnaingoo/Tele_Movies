import type { KnownProvider, ScrapeOptions } from "@/lib/scraper/types";
import { KNOWN_PROVIDERS } from "@/lib/scraper/types";

const CATEGORY_KEYWORDS: Record<string, string> = {
  asian: "asian",
  japanese: "japanese",
  amateur: "amateur",
  milf: "milf",
  "3d-animation": "3d animation",
  "3d animation": "3d animation",
  myanmar: "myanmar",
  action: "action",
  drama: "drama",
  comedy: "comedy",
  romance: "romance",
  horror: "horror",
};

export function slugifyCategory(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function searchTermFromOptions(options: Pick<ScrapeOptions, "category" | "keyword">): string {
  if (options.keyword?.trim()) return options.keyword.trim();
  if (options.category?.trim()) {
    const key = options.category.trim().toLowerCase();
    const slug = slugifyCategory(key);
    return CATEGORY_KEYWORDS[key] || CATEGORY_KEYWORDS[slug] || options.category.trim();
  }
  return "asian";
}

export function categoryLabelFromOptions(
  options: Pick<ScrapeOptions, "category" | "keyword">,
): string | null {
  if (options.keyword?.trim()) return options.keyword.trim();
  if (options.category?.trim()) return options.category.trim();
  return null;
}

export function normalizeScrapeOptions(raw: {
  category?: string;
  keyword?: string;
  page?: number;
  limit?: number;
  api_only?: boolean;
  active_providers?: string[];
}): ScrapeOptions {
  const providers = (raw.active_providers ?? [])
    .map((item) => String(item || "").trim().toLowerCase())
    .filter(
      (item, index, arr): item is KnownProvider =>
        Boolean(item) &&
        (KNOWN_PROVIDERS as readonly string[]).includes(item) &&
        arr.indexOf(item) === index,
    );

  const page = Number.isFinite(raw.page) ? Math.floor(raw.page as number) : 1;
  const limit = Number.isFinite(raw.limit) ? Math.floor(raw.limit as number) : 20;

  return {
    category: raw.category?.trim() || null,
    keyword: raw.keyword?.trim() || null,
    page: Math.max(1, Math.min(100, page)),
    limit: Math.max(1, Math.min(60, limit)),
    apiOnly: Boolean(raw.api_only),
    activeProviders: providers.length ? providers : null,
  };
}

/** HTML listing URL overrides for xnxx / xvideos when category/keyword is set. */
export function providerListingUrls(options: ScrapeOptions): Record<string, string> {
  const term = searchTermFromOptions(options);
  const page = Math.max(1, options.page);
  const xnxxPath = encodeURIComponent(term.replace(/ /g, "+")).replace(/%2B/g, "+");
  const xvideosP = Math.max(0, page - 1);
  return {
    xnxx: `https://www.xnxx.com/search/${xnxxPath}/${page}`,
    xvideos: `https://www.xvideos.com/?k=${encodeURIComponent(term)}&p=${xvideosP}`,
    eporner: `https://www.eporner.com/search/${encodeURIComponent(term)}/${page}/`,
    redtube: `https://www.redtube.com/?search=${encodeURIComponent(term)}&page=${page}`,
  };
}
