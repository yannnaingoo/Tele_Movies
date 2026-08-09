export type VideoCandidate = {
  sourceName: string;
  sourceUrl: string;
  title: string;
  description?: string | null;
  thumbnailUrl?: string | null;
  streamUrl?: string | null;
  embedUrl?: string | null;
  categorySlugs?: string[];
};

export type ScrapeOptions = {
  category?: string | null;
  keyword?: string | null;
  page: number;
  limit: number;
  apiOnly: boolean;
  activeProviders?: string[] | null;
};

export type SourceCounts = {
  discovered_count: number;
  inserted_count: number;
  rejected_count: number;
  failed_count: number;
  skipped_existing: number;
  queue_processed: number;
};

export type IngestResult = {
  ok: boolean;
  mode: "serverless";
  options: ScrapeOptions & { searchTerm: string; categorySlug: string | null };
  api: {
    fetched: number;
    inserted: number;
    skipped_existing: number;
    rejected: number;
    failed: number;
  };
  html: Array<{
    source: string;
    discovered_count: number;
    inserted_count: number;
    rejected_count: number;
    failed_count: number;
    skipped_existing: number;
    queue_processed: number;
  }>;
  message: string;
};

export const BATCH_LIMIT = 5;
export const KNOWN_PROVIDERS = ["eporner", "redtube", "xnxx", "xvideos"] as const;
export type KnownProvider = (typeof KNOWN_PROVIDERS)[number];

export const SCRAPER_UA =
  "Mozilla/5.0 (compatible; MMTeleServerless/1.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";
