from datetime import datetime, timezone
import logging
import re
from typing import Any, Optional
from slugify import slugify
from supabase import create_client, Client
from src.models import VideoCandidate
from src.scrapers.base import BATCH_LIMIT
from src.services.local_scrape_queue import LocalScrapeQueue
from src.extractors.redtube import normalize_redtube_playback
from src.extractors.eporner import normalize_eporner_playback
from src.extractors.tube_normalize import normalize_xvideos_family_playback

logger = logging.getLogger(__name__)


def as_bool(value: Any) -> bool:
    """Normalize DB/API boolean quirks (true/false/'true'/'1'/1)."""
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value != 0
    if isinstance(value, str):
        return value.strip().lower() in {"1", "true", "t", "yes", "y", "on"}
    return bool(value)


def _is_missing_scrape_queue(exc: BaseException) -> bool:
    message = str(exc)
    return "scrape_queue" in message and ("PGRST205" in message or "schema cache" in message or "404" in message)


class Repository:
    def __init__(self, url: str, key: str):
        self.client: Client = create_client(url, key)
        self._remote_queue_available: Optional[bool] = None
        self._local_queue = LocalScrapeQueue()

    def begin_run(self, source_name: str) -> str:
        return self.client.table("scrape_runs").insert({"source_name": source_name}).execute().data[0]["id"]

    def finish_run(self, run_id: str, **counts: int) -> None:
        self.client.table("scrape_runs").update({**counts, "completed_at": datetime.now(timezone.utc).isoformat()}).eq("id", run_id).execute()

    def source_exists(self, source_url: str) -> bool:
        return bool(self.client.table("videos").select("id").eq("source_url", source_url).limit(1).execute().data)

    def insert_candidate(
        self,
        candidate: VideoCandidate,
        category_slugs: Optional[list[str]] = None,
        category_names: Optional[dict[str, str]] = None,
    ) -> dict:
        base_slug = slugify(candidate.title)[:110] or "video"
        slug = f"{base_slug}-{abs(hash(candidate.source_url)) % 1000000}"
        stream_url = candidate.stream_url
        embed_url = candidate.embed_url

        stream_url, embed_url, is_redtube = normalize_redtube_playback(
            source_url=candidate.source_url,
            stream_url=stream_url,
            embed_url=embed_url,
        )
        stream_url, embed_url, is_eporner = normalize_eporner_playback(
            source_url=candidate.source_url,
            stream_url=stream_url,
            embed_url=embed_url,
        )
        stream_url, embed_url, is_xv = normalize_xvideos_family_playback(
            source_url=candidate.source_url,
            stream_url=stream_url,
            embed_url=embed_url,
        )
        if is_redtube or is_eporner or is_xv:
            logger.info(
                "Tube insert normalized to stable embed source=%s embed=%s",
                candidate.source_url,
                embed_url,
            )
        payload = {
            "source_name": candidate.source_name,
            "source_url": candidate.source_url,
            "title": candidate.title.strip(),
            "description": candidate.description.strip() or None,
            "thumbnail_url": candidate.thumbnail_url,
            "stream_url": stream_url,
            "embed_url": embed_url,
            "slug": slug,
            "status": "pending",
        }
        logger.info(
            "Inserting pending video source=%s title=%s has_stream=%s has_embed=%s",
            candidate.source_url,
            candidate.title,
            bool(candidate.stream_url),
            bool(candidate.embed_url),
        )
        result = self.client.table("videos").insert(payload).execute()
        if not result.data:
            raise RuntimeError(f"Insert returned no data for {candidate.source_url}")
        row = result.data[0]
        slugs = list(category_slugs or []) + list(getattr(candidate, "category_slugs", ()) or ())
        # Deduplicate while preserving order.
        seen: set[str] = set()
        unique_slugs = []
        for item in slugs:
            key = (item or "").strip().lower()
            if not key or key in seen:
                continue
            seen.add(key)
            unique_slugs.append(key)
        if unique_slugs:
            try:
                self.attach_categories(row["id"], unique_slugs, names=category_names)
            except Exception:
                logger.exception("Failed attaching categories %s to video %s", unique_slugs, row.get("id"))
        return row

    def resolve_category_ids(self, slugs: list[str], *, names: Optional[dict[str, str]] = None) -> list[str]:
        if not slugs:
            return []
        # Create any missing category rows so custom scrape tags appear site-wide.
        self.ensure_categories(slugs, names=names)
        result = (
            self.client.table("categories")
            .select("id,slug")
            .in_("slug", slugs)
            .execute()
        )
        found = {row["slug"]: row["id"] for row in (result.data or [])}
        missing = [slug for slug in slugs if slug not in found]
        if missing:
            logger.warning("Unknown category slugs after ensure (skipped): %s", missing)
        return [found[slug] for slug in slugs if slug in found]

    def ensure_categories(self, slugs: list[str], *, names: Optional[dict[str, str]] = None) -> int:
        """Insert missing categories by slug. Returns number of newly created rows."""
        cleaned = []
        seen: set[str] = set()
        for slug in slugs:
            key = (slug or "").strip().lower()
            if not key or key in seen:
                continue
            if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", key):
                logger.warning("Skipping invalid category slug: %s", key)
                continue
            seen.add(key)
            cleaned.append(key)
        if not cleaned:
            return 0

        existing = (
            self.client.table("categories")
            .select("slug")
            .in_("slug", cleaned)
            .execute()
            .data
            or []
        )
        have = {row["slug"] for row in existing}
        missing = [slug for slug in cleaned if slug not in have]
        if not missing:
            return 0

        def title_from_slug(slug: str) -> str:
            if names and names.get(slug):
                return names[slug].strip()[:80]
            return " ".join(part.upper() if part in {"3d", "milf"} else part.capitalize() for part in slug.split("-"))

        # Put custom scrape categories near the end of the list.
        max_sort = 100
        try:
            sort_rows = (
                self.client.table("categories")
                .select("sort_order")
                .order("sort_order", desc=True)
                .limit(1)
                .execute()
                .data
                or []
            )
            if sort_rows:
                max_sort = int(sort_rows[0].get("sort_order") or 100)
        except Exception:
            logger.exception("Failed reading max category sort_order")

        payload = []
        for index, slug in enumerate(missing, start=1):
            payload.append(
                {
                    "slug": slug,
                    "name": title_from_slug(slug)[:80],
                    "sort_order": max_sort + index * 10,
                }
            )
        self.client.table("categories").upsert(payload, on_conflict="slug").execute()
        logger.info("Ensured custom categories: %s", [row["slug"] for row in payload])
        return len(payload)

    def attach_categories(
        self,
        video_id: str,
        slugs: list[str],
        *,
        names: Optional[dict[str, str]] = None,
    ) -> int:
        category_ids = self.resolve_category_ids(slugs, names=names)
        if not category_ids:
            return 0
        payload = [{"video_id": video_id, "category_id": cid} for cid in category_ids]
        self.client.table("video_categories").upsert(
            payload,
            on_conflict="video_id,category_id",
            ignore_duplicates=True,
        ).execute()
        logger.info("Attached categories %s to video %s", slugs, video_id)
        return len(category_ids)

    def list_enabled_provider_ids(self) -> list[str]:
        """
        Return provider ids that are toggled ON in scraper_providers.
        Falls back to all known providers if the table is missing.
        """
        defaults = ["eporner", "redtube", "xnxx", "xvideos"]
        try:
            result = (
                self.client.table("scraper_providers")
                .select("id,is_enabled")
                .execute()
            )
        except Exception as exc:
            message = str(exc)
            if "scraper_providers" in message or "PGRST205" in message:
                logger.warning(
                    "scraper_providers missing — enabling all providers by default "
                    "(apply supabase/migrations/015_scraper_providers.sql)"
                )
                return defaults
            raise

        rows = result.data or []
        if not rows:
            return defaults
        enabled = [str(row["id"]).lower() for row in rows if as_bool(row.get("is_enabled"))]
        logger.info("Loaded scraper_providers enabled=%s", enabled)
        return enabled

    def unannounced_published_videos(self) -> list[dict]:
        query = (
            self.client.table("videos")
            .select("*")
            .eq("status", "published")
            .is_("telegram_posted_at", "null")
            .order("created_at")
        )
        try:
            return query.is_("deleted_at", "null").execute().data
        except Exception as exc:
            # Pre-migration compatibility when deleted_at is not applied yet.
            if "deleted_at" in str(exc):
                logger.warning("videos.deleted_at missing — apply supabase/migrations/006_video_trash.sql")
                return query.execute().data
            raise

    def mark_posted(self, video_id: str, message_id: int) -> None:
        self.client.table("videos").update({"telegram_message_id": message_id, "telegram_posted_at": datetime.now(timezone.utc).isoformat()}).eq("id", video_id).is_("telegram_posted_at", "null").execute()

    def list_enabled_sources(self) -> list[dict]:
        return [row for row in self.list_sources_overview() if as_bool(row.get("is_enabled"))]

    def list_sources_overview(self) -> list[dict]:
        """Fresh DB read of all scraper_sources (no process-local cache)."""
        try:
            result = (
                self.client.table("scraper_sources")
                .select("*")
                .order("display_name")
                .execute()
            )
        except Exception:
            logger.exception(
                "Failed to load scraper_sources. Apply supabase/migrations/004_scraper_sources.sql first."
            )
            return []
        rows = []
        for row in result.data or []:
            normalized = dict(row)
            normalized["is_enabled"] = as_bool(row.get("is_enabled"))
            rows.append(normalized)
        enabled = sum(1 for row in rows if row["is_enabled"])
        logger.info("Loaded %s scraper sources from DB (%s enabled)", len(rows), enabled)
        return rows

    def _use_local_queue(self) -> bool:
        return self._remote_queue_available is False

    def _mark_remote_queue_missing(self, source_name: str) -> None:
        if self._remote_queue_available is not False:
            logger.warning(
                "[%s] public.scrape_queue missing in Supabase — using local SQLite queue fallback "
                "(apply supabase/migrations/005_scrape_queue.sql when ready)",
                source_name,
            )
        self._remote_queue_available = False

    def enqueue_discovered_urls(self, source_name: str, urls: list[str]) -> int:
        """Upsert listing URLs into scrape_queue; existing rows keep their is_processed flag."""
        if not urls:
            logger.info("[%s] Discovery returned 0 URLs — nothing to enqueue", source_name)
            return 0

        if self._use_local_queue():
            return self._local_queue.enqueue(source_name, urls)

        inserted = 0
        chunk_size = 50
        for offset in range(0, len(urls), chunk_size):
            chunk = urls[offset : offset + chunk_size]
            payload = [{"source_name": source_name, "source_url": url, "is_processed": False} for url in chunk]
            try:
                result = (
                    self.client.table("scrape_queue")
                    .upsert(payload, on_conflict="source_name,source_url", ignore_duplicates=True)
                    .execute()
                )
                inserted += len(result.data or [])
                self._remote_queue_available = True
            except Exception as exc:
                if _is_missing_scrape_queue(exc):
                    self._mark_remote_queue_missing(source_name)
                    return self._local_queue.enqueue(source_name, urls)
                logger.exception("[%s] Queue upsert failed; falling back to per-row inserts", source_name)
                for url in chunk:
                    try:
                        existing = (
                            self.client.table("scrape_queue")
                            .select("id")
                            .eq("source_name", source_name)
                            .eq("source_url", url)
                            .limit(1)
                            .execute()
                            .data
                        )
                        if existing:
                            continue
                        self.client.table("scrape_queue").insert(
                            {"source_name": source_name, "source_url": url, "is_processed": False}
                        ).execute()
                        inserted += 1
                    except Exception as row_exc:
                        if _is_missing_scrape_queue(row_exc):
                            self._mark_remote_queue_missing(source_name)
                            return self._local_queue.enqueue(source_name, urls)
                        logger.exception("[%s] Failed enqueue %s", source_name, url)
        logger.info("[%s] Remote queue enqueue attempted=%s newly_tracked~=%s", source_name, len(urls), inserted)
        return inserted

    def fetch_unprocessed_batch(self, source_name: str, limit: int = BATCH_LIMIT) -> list[dict]:
        """Fetch next LIMIT unprocessed queue items for this source."""
        if self._use_local_queue():
            return self._local_queue.fetch_batch(source_name, limit=limit)

        try:
            result = (
                self.client.table("scrape_queue")
                .select("id,source_name,source_url,is_processed,created_at")
                .eq("source_name", source_name)
                .eq("is_processed", False)
                .order("created_at")
                .limit(max(1, min(limit, BATCH_LIMIT)))
                .execute()
            )
            self._remote_queue_available = True
        except Exception as exc:
            if _is_missing_scrape_queue(exc):
                self._mark_remote_queue_missing(source_name)
                return self._local_queue.fetch_batch(source_name, limit=limit)
            raise
        rows = result.data or []
        logger.info("[%s] Remote queue claimed %s unprocessed item(s) (LIMIT %s)", source_name, len(rows), limit)
        return rows

    def mark_queue_processed(self, queue_id: str, error: Optional[str] = None) -> None:
        if self._use_local_queue():
            self._local_queue.mark_processed(queue_id, error=error)
            return

        try:
            payload = {
                "is_processed": True,
                "processed_at": datetime.now(timezone.utc).isoformat(),
                "last_error": error,
            }
            self.client.table("scrape_queue").update(payload).eq("id", queue_id).execute()
            logger.info("Remote queue marked processed id=%s error=%s", queue_id, error)
            self._remote_queue_available = True
        except Exception as exc:
            if _is_missing_scrape_queue(exc):
                self._mark_remote_queue_missing("queue")
                self._local_queue.mark_processed(queue_id, error=error)
                return
            raise

    def unprocessed_count(self, source_name: str) -> int:
        if self._use_local_queue():
            return self._local_queue.unprocessed_count(source_name)
        try:
            result = (
                self.client.table("scrape_queue")
                .select("id", count="exact")
                .eq("source_name", source_name)
                .eq("is_processed", False)
                .execute()
            )
            self._remote_queue_available = True
            return result.count or 0
        except Exception as exc:
            if _is_missing_scrape_queue(exc):
                self._mark_remote_queue_missing(source_name)
                return self._local_queue.unprocessed_count(source_name)
            raise
