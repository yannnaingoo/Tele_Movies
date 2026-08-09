import { ingestApiCandidates } from "@/lib/scraper/apiProviders";
import {
  categoryLabelFromOptions,
  providerListingUrls,
  searchTermFromOptions,
  slugifyCategory,
} from "@/lib/scraper/categoryMap";
import { processHtmlSource } from "@/lib/scraper/dynamicSource";
import {
  ensureCategories,
  listEnabledProviderIds,
  listEnabledSources,
} from "@/lib/scraper/repository";
import type { IngestResult, ScrapeOptions } from "@/lib/scraper/types";
import { KNOWN_PROVIDERS } from "@/lib/scraper/types";
import { createAdminDataClient } from "@/lib/supabase/server";

let runLock = false;

/**
 * Fully serverless Discover ingest (EPorner/RedTube APIs + HTML scraper_sources).
 * Replaces the Python VPS worker `POST /run`.
 */
export async function runServerlessIngest(options: ScrapeOptions): Promise<IngestResult> {
  if (runLock) {
    return {
      ok: false,
      mode: "serverless",
      options: {
        ...options,
        searchTerm: searchTermFromOptions(options),
        categorySlug: null,
      },
      api: { fetched: 0, inserted: 0, skipped_existing: 0, rejected: 0, failed: 0 },
      html: [],
      message: "A scrape run is already in progress. Try again shortly.",
    };
  }

  runLock = true;
  const searchTerm = searchTermFromOptions(options);
  const label = categoryLabelFromOptions(options);
  const categorySlug = label ? slugifyCategory(label) : null;
  const categorySlugs = categorySlug ? [categorySlug] : [];
  const categoryNames =
    categorySlug && label ? { [categorySlug]: label } : ({} as Record<string, string>);

  const htmlResults: IngestResult["html"] = [];
  let apiTotals = {
    fetched: 0,
    inserted: 0,
    skipped_existing: 0,
    rejected: 0,
    failed: 0,
  };

  try {
    const db = await createAdminDataClient();
    if (categorySlugs.length) {
      await ensureCategories(db, categorySlugs, categoryNames).catch(() => undefined);
    }

    const dbEnabled = await listEnabledProviderIds(db);
    const active = new Set(
      (options.activeProviders?.length
        ? options.activeProviders.filter((p) => dbEnabled.has(p))
        : [...dbEnabled]
      ).map((p) => p.toLowerCase()),
    );

    const apiProviders = ["eporner", "redtube"].filter((p) => active.has(p));
    if (apiProviders.length) {
      apiTotals = await ingestApiCandidates({
        query: searchTerm,
        perPage: options.limit,
        page: options.page,
        categorySlugs,
        categoryNames,
        providers: apiProviders,
      });
    }

    if (!options.apiOnly) {
      const sources = await listEnabledSources(db);
      const listingOverrides =
        options.category || options.keyword ? providerListingUrls(options) : {};
      const gated = new Set<string>(KNOWN_PROVIDERS);

      for (const row of sources) {
        const name = String(row.name || "").toLowerCase();
        if (gated.has(name) && !active.has(name)) continue;

        const listingUrl = listingOverrides[name] || row.listing_url;
        const counts = await processHtmlSource({
          sourceId: row.id,
          sourceName: row.name,
          listingUrl,
          selectors: (row.selectors || {}) as Record<string, unknown>,
          maxDetailPages: row.max_detail_pages,
          categorySlugs,
          categoryNames,
        });
        htmlResults.push({ source: row.name, ...counts });
      }
    }

    const htmlInserted = htmlResults.reduce((sum, row) => sum + row.inserted_count, 0);
    const totalInserted = apiTotals.inserted + htmlInserted;

    return {
      ok: true,
      mode: "serverless",
      options: {
        ...options,
        searchTerm,
        categorySlug,
      },
      api: apiTotals,
      html: htmlResults,
      message:
        totalInserted > 0
          ? `Serverless scrape finished — ${totalInserted} new pending video(s) in Discover.`
          : "Serverless scrape finished — no new videos inserted (duplicates, filters, or empty listings).",
    };
  } finally {
    runLock = false;
  }
}
