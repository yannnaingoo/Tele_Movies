import logging
import threading
from collections import Counter
from typing import Optional
from src.config import settings
from src.scrapers.base import BATCH_LIMIT
from src.scrapers.dynamic import DynamicSourceScraper
from src.fetchers.api_video_fetcher import ingest_api_candidates
from src.services.content_safety import rejection_reason
from src.services.supabase_repository import Repository
from src.services.telegram_poster import TelegramPoster

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger(__name__)

_run_lock = threading.Lock()


def process(
    scraper,
    repository: Repository,
    category_slugs: Optional[list[str]] = None,
    category_names: Optional[dict[str, str]] = None,
) -> dict:
    """Discover listing URLs into scrape_queue, then process the next 5 unprocessed items."""
    scraper.max_detail_pages = min(int(getattr(scraper, "max_detail_pages", BATCH_LIMIT) or BATCH_LIMIT), BATCH_LIMIT)
    counts = {
        "discovered_count": 0,
        "inserted_count": 0,
        "rejected_count": 0,
        "failed_count": 0,
        "skipped_existing": 0,
        "queue_processed": 0,
    }
    rejection_reasons: Counter[str] = Counter()
    run_id: Optional[str] = None
    remaining = 0
    slugs = list(category_slugs or [])
    names = dict(category_names or {})

    try:
        run_id = repository.begin_run(scraper.source_name)
        logger.info("[%s] scrape_runs row created id=%s", scraper.source_name, run_id)
    except Exception:
        logger.exception("[%s] Failed to create scrape_runs row; continuing without run record", scraper.source_name)

    try:
        logger.info(
            "[%s] STEP 1/4 start listing_url=%s batch_limit=%s source_id=%s",
            scraper.source_name,
            getattr(scraper, "listing_url", None),
            scraper.max_detail_pages,
            getattr(scraper, "source_id", None),
        )

        # 1) Refresh discovery queue from live listing (new URLs only; processed stay processed).
        discovered = scraper.discover_listing_urls()
        logger.info("[%s] STEP 2/4 discovery complete urls=%s", scraper.source_name, len(discovered))
        if discovered:
            logger.info("[%s] Discovery samples: %s", scraper.source_name, discovered[:5])

        enqueued = repository.enqueue_discovered_urls(scraper.source_name, discovered)
        remaining = repository.unprocessed_count(scraper.source_name)
        logger.info(
            "[%s] STEP 3/4 queue ready newly_enqueued~=%s unprocessed=%s",
            scraper.source_name,
            enqueued,
            remaining,
        )

        # 2) Micro-batch: next 5 where is_processed = false.
        batch = repository.fetch_unprocessed_batch(scraper.source_name, limit=BATCH_LIMIT)
        if not batch:
            logger.warning(
                "[%s] No unprocessed queue items — listing may be empty or all URLs already processed",
                scraper.source_name,
            )
        else:
            logger.info(
                "[%s] STEP 4/4 processing batch size=%s urls=%s",
                scraper.source_name,
                len(batch),
                [item.get("source_url") for item in batch],
            )

        # 3) Process batch, then mark each item processed and commit.
        for index, item in enumerate(batch, start=1):
            queue_id = item["id"]
            source_url = item["source_url"]
            counts["discovered_count"] += 1
            error_message = None
            logger.info(
                "[%s] Batch item %s/%s queue_id=%s url=%s",
                scraper.source_name,
                index,
                len(batch),
                queue_id,
                source_url,
            )
            try:
                if repository.source_exists(source_url):
                    counts["skipped_existing"] += 1
                    logger.info("[%s] Skip existing video for %s", scraper.source_name, source_url)
                else:
                    logger.info("[%s] Scraping detail page %s", scraper.source_name, source_url)
                    candidate = scraper.scrape_detail(source_url)
                    if not candidate:
                        counts["failed_count"] += 1
                        error_message = "detail parse returned no candidate"
                        logger.warning("[%s] Detail scrape returned empty for %s", scraper.source_name, source_url)
                    else:
                        reason = rejection_reason(candidate)
                        if reason:
                            counts["rejected_count"] += 1
                            rejection_reasons[reason] += 1
                            error_message = reason
                            logger.warning(
                                "[%s] Rejected %s (%s): %s",
                                scraper.source_name,
                                source_url,
                                candidate.title[:80],
                                reason,
                            )
                        else:
                            inserted = repository.insert_candidate(
                                candidate,
                                category_slugs=slugs,
                                category_names=names,
                            )
                            counts["inserted_count"] += 1
                            logger.info(
                                "[%s] Inserted pending id=%s title=%s",
                                scraper.source_name,
                                inserted.get("id"),
                                candidate.title,
                            )
            except Exception as exc:
                logger.exception("[%s] Failed processing queue item %s", scraper.source_name, source_url)
                counts["failed_count"] += 1
                error_message = str(exc)

            try:
                repository.mark_queue_processed(queue_id, error=error_message)
                counts["queue_processed"] += 1
                logger.info(
                    "[%s] Marked processed queue_id=%s status=%s",
                    scraper.source_name,
                    queue_id,
                    error_message or "ok",
                )
            except Exception:
                logger.exception("[%s] Failed to mark queue item processed id=%s", scraper.source_name, queue_id)

        logger.info(
            "[%s] Batch complete processed=%s remaining_unprocessed≈%s",
            scraper.source_name,
            counts["queue_processed"],
            max(0, remaining - counts["queue_processed"]),
        )
    except Exception:
        logger.exception("Source run failed: %s", scraper.source_name)
        counts["failed_count"] += 1
    finally:
        if run_id:
            try:
                repository.finish_run(
                    run_id,
                    discovered_count=counts["discovered_count"],
                    inserted_count=counts["inserted_count"],
                    rejected_count=counts["rejected_count"],
                    failed_count=counts["failed_count"],
                )
            except Exception:
                logger.exception("[%s] Failed to finalize scrape_runs row", scraper.source_name)
        logger.info(
            "[%s] Run finished inserted=%s discovered=%s rejected=%s skipped_existing=%s "
            "queue_processed=%s failed=%s rejection_breakdown=%s",
            scraper.source_name,
            counts["inserted_count"],
            counts["discovered_count"],
            counts["rejected_count"],
            counts["skipped_existing"],
            counts["queue_processed"],
            counts["failed_count"],
            dict(rejection_reasons) or {},
        )
    return counts


def run_all(options: Optional["ScrapeOptions"] = None) -> None:
    from src.services.category_map import (
        KNOWN_PROVIDERS,
        ScrapeOptions,
        normalize_scrape_options,
        provider_listing_urls,
    )

    opts: ScrapeOptions = options or normalize_scrape_options(
        keyword=settings.api_fetch_query,
        limit=settings.api_fetch_per_page,
    )
    category_slugs = [opts.category_slug] if opts.category_slug else []
    category_names = (
        {opts.category_slug: opts.category_label}
        if opts.category_slug and opts.category_label
        else {}
    )

    if not _run_lock.acquire(blocking=False):
        logger.warning("Scraper run already in progress; ignoring duplicate trigger")
        return

    try:
        logger.info(
            "=== Scraper run_all START category=%s keyword=%s page=%s limit=%s search=%s "
            "active_providers=%s category_slug=%s ===",
            opts.category,
            opts.keyword,
            opts.page,
            opts.limit,
            opts.search_term,
            opts.active_providers,
            opts.category_slug,
        )
        repository = Repository(settings.supabase_url, settings.supabase_service_role_key)
        poster = TelegramPoster(settings.telegram_bot_token, settings.telegram_channel_id, settings.site_url)

        if category_slugs:
            try:
                repository.ensure_categories(category_slugs, names=category_names)
            except Exception:
                logger.exception("Failed ensuring scrape categories %s", category_slugs)

        db_enabled = set(repository.list_enabled_provider_ids())
        if opts.active_providers:
            active = set(opts.active_providers) & db_enabled
            logger.info(
                "Provider filter request=%s db_enabled=%s → active=%s",
                list(opts.active_providers),
                sorted(db_enabled),
                sorted(active),
            )
        else:
            active = db_enabled
            logger.info("Provider toggles from DB: %s", sorted(active))

        # Standalone API fetchers (EPorner + RedTube) → pending Discover queue.
        api_providers = [p for p in ("eporner", "redtube") if p in active]
        if settings.api_fetch_enabled and api_providers:
            try:
                logger.info(
                    "=== API fetchers START query=%s page=%s per_page=%s categories=%s providers=%s ===",
                    opts.search_term,
                    opts.page,
                    opts.limit,
                    category_slugs,
                    api_providers,
                )
                api_counts = ingest_api_candidates(
                    repository,
                    query=opts.search_term,
                    per_page=opts.limit,
                    page=opts.page,
                    category_slugs=category_slugs,
                    category_names=category_names,
                    providers=api_providers,
                )
                logger.info("=== API fetchers FINISHED %s ===", api_counts)
            except Exception:
                logger.exception("API fetchers failed — continuing with configured HTML scrapers")
        elif not settings.api_fetch_enabled:
            logger.info("API fetchers disabled (API_FETCH_ENABLED=false)")
        else:
            logger.info("API fetchers skipped — eporner/redtube toggled off")

        if opts.api_only:
            logger.info("api_only=true — skipping HTML scraper_sources")
        else:
            overview = repository.list_sources_overview()
            enabled = [row for row in overview if row.get("is_enabled")]
            disabled = [row for row in overview if not row.get("is_enabled")]
            listing_overrides = provider_listing_urls(opts) if (opts.category or opts.keyword) else {}

            # Toggleable HTML providers (xnxx/xvideos) must be in `active`.
            # Other sources (yametsanda, mmallcar, …) still run when is_enabled.
            gated = set(KNOWN_PROVIDERS)
            filtered = []
            for row in enabled:
                name = str(row.get("name") or "").lower()
                if name in gated and name not in active:
                    logger.info("[%s] Skipping HTML source — provider toggle OFF", name)
                    continue
                filtered.append(row)

            logger.info(
                "Source overview: total=%s enabled=%s after_provider_filter=%s disabled=%s "
                "enabled_names=%s overrides=%s",
                len(overview),
                len(enabled),
                len(filtered),
                len(disabled),
                [r.get("name") for r in filtered],
                listing_overrides,
            )
            if not filtered:
                logger.warning(
                    "No HTML scraper sources to run after provider filters. "
                    "Enable sources in Admin → Discover provider toggles / Scraper sources."
                )

            for index, row in enumerate(filtered, start=1):
                name = row.get("name") or row.get("id")
                try:
                    row_for_run = dict(row)
                    override = listing_overrides.get(str(name).lower())
                    if override:
                        logger.info("[%s] Overriding listing_url for category/keyword → %s", name, override)
                        row_for_run["listing_url"] = override
                    logger.info("=== [%s/%s] Running enabled source: %s ===", index, len(filtered), name)
                    logger.info(
                        "[%s] Config listing_url=%s selectors.listing.item_selector=%s",
                        name,
                        row_for_run.get("listing_url"),
                        ((row_for_run.get("selectors") or {}).get("listing") or {}).get("item_selector"),
                    )
                    scraper = DynamicSourceScraper.from_row(row_for_run)
                    process(
                        scraper,
                        repository,
                        category_slugs=category_slugs,
                        category_names=category_names,
                    )
                except Exception:
                    logger.exception("Unhandled error for source %s — continuing with next source", name)

        pending_telegram = repository.unannounced_published_videos()
        if getattr(settings, "telegram_post_on_scrape", False):
            logger.info("Telegram announce (scrape-time) candidates=%s", len(pending_telegram or []))
            for video in pending_telegram or []:
                try:
                    message_id = poster.post(video)
                    repository.mark_posted(video["id"], message_id)
                    logger.info("Telegram posted video_id=%s message_id=%s", video["id"], message_id)
                except Exception as exc:
                    # Do not treat Telegram outages as scraper failures; keep going.
                    logger.warning("Telegram posting failed for %s: %s", video.get("id"), exc)
        else:
            logger.info(
                "Telegram scrape-time posting disabled — %s published video(s) remain queued "
                "for Next.js daily cron (/api/cron/telegram-post)",
                len(pending_telegram or []),
            )
    finally:
        _run_lock.release()
        logger.info("=== Scraper run_all FINISHED ===")


def main() -> None:
    run_all()


if __name__ == "__main__":
    main()
