from __future__ import annotations

import logging
import re
from typing import Any, Optional
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from src.models import VideoCandidate
from src.services.content_safety import rejection_reason
from src.services.supabase_repository import Repository
from src.extractors.redtube import build_redtube_embed_url, extract_redtube_id, normalize_redtube_playback
from src.extractors.eporner import build_eporner_embed_url, normalize_eporner_playback

logger = logging.getLogger(__name__)

DEFAULT_QUERY = "asian"
DEFAULT_PER_PAGE = 30
USER_AGENT = (
    "Mozilla/5.0 (compatible; MMTeleFetcher/1.0; +https://localhost) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
)


def _http_get_json(url: str, timeout: int = 30) -> dict[str, Any]:
    request = Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/json,text/plain,*/*",
        },
        method="GET",
    )
    with urlopen(request, timeout=timeout) as response:
        raw = response.read().decode("utf-8", errors="replace")
    import json

    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError(f"Expected JSON object from {url}")
    return data


def _categories_text(*parts: Any) -> str:
    labels: list[str] = []
    blocked = re.compile(
        r"\b(minor|underage|schoolgirl|schoolboy|teen|rape|forced|incest|drugged|sleeping)\b",
        re.I,
    )
    for part in parts:
        if part is None:
            continue
        values: list[Any]
        if isinstance(part, str):
            values = part.split(",")
        elif isinstance(part, (list, tuple)):
            values = list(part)
        else:
            continue
        for item in values:
            if isinstance(item, dict):
                label = str(item.get("tag_name") or item.get("name") or item.get("tag") or "").strip()
            else:
                label = str(item).strip()
            if not label or blocked.search(label):
                continue
            if label not in labels:
                labels.append(label)
    return ", ".join(labels)


class EpornerApiFetcher:
    """Fetch pending Discover items from the EPorner public JSON API."""

    source_name = "eporner-api"
    # Working endpoint (user-facing docs sometimes show /api/v2/web/search/ which returns HTML).
    search_url = "https://www.eporner.com/api/v2/video/search/"

    def __init__(
        self,
        query: str = DEFAULT_QUERY,
        per_page: int = DEFAULT_PER_PAGE,
        page: int = 1,
        category_slugs: Optional[tuple[str, ...]] = None,
    ):
        self.query = (query or DEFAULT_QUERY).strip() or DEFAULT_QUERY
        self.per_page = max(1, min(int(per_page or DEFAULT_PER_PAGE), 60))
        self.page = max(1, int(page or 1))
        self.category_slugs = tuple(category_slugs or ())

    def fetch_candidates(self) -> list[VideoCandidate]:
        params = urlencode(
            {
                "query": self.query,
                "per_page": self.per_page,
                "page": self.page,
                "order": "latest",
                "thumbsize": "big",
                "format": "json",
            }
        )
        url = f"{self.search_url}?{params}"
        logger.info("[%s] GET %s", self.source_name, url)
        payload = _http_get_json(url)
        videos = payload.get("videos") or []
        candidates: list[VideoCandidate] = []
        for row in videos:
            if not isinstance(row, dict):
                continue
            video_id = str(row.get("id") or "").strip()
            title = str(row.get("title") or "").strip()
            source_url = str(row.get("url") or "").strip()
            embed_url = str(row.get("embed") or row.get("embed_url") or "").strip() or None
            thumb = row.get("default_thumb")
            if isinstance(thumb, dict):
                thumbnail_url = str(thumb.get("src") or "").strip() or None
            else:
                thumbnail_url = str(thumb or row.get("addtime") or "").strip() or None
                if thumbnail_url and not thumbnail_url.startswith("http"):
                    thumbnail_url = None
            if not thumbnail_url:
                thumbs = row.get("thumbs") or []
                if isinstance(thumbs, list) and thumbs and isinstance(thumbs[0], dict):
                    thumbnail_url = str(thumbs[0].get("src") or "").strip() or None

            if not source_url and video_id:
                source_url = f"https://www.eporner.com/video-{video_id}/"
            embed_url = (
                build_eporner_embed_url(video_id, source_url, embed_url or "")
                or embed_url
                or (f"https://www.eporner.com/embed/{video_id}/" if video_id else None)
            )
            if not title or not source_url:
                continue

            categories = _categories_text(row.get("keywords"), row.get("categories"), row.get("tags"))
            description_bits = [f"EPorner ID: {video_id}"] if video_id else []
            if categories:
                description_bits.append(f"Categories: {categories}")
            if self.query:
                description_bits.append(f"Search: {self.query}")

            stream_url, embed_url, _ = normalize_eporner_playback(
                source_url=source_url,
                stream_url=None,
                embed_url=embed_url,
            )
            candidates.append(
                VideoCandidate(
                    source_name=self.source_name,
                    source_url=source_url,
                    title=title,
                    description=" | ".join(description_bits),
                    thumbnail_url=thumbnail_url,
                    stream_url=stream_url,
                    embed_url=embed_url,
                    category_slugs=self.category_slugs,
                )
            )
        logger.info("[%s] parsed candidates=%s", self.source_name, len(candidates))
        return candidates


class RedtubeApiFetcher:
    """Fetch pending Discover items from the RedTube public JSON API."""

    source_name = "redtube-api"
    search_url = "https://api.redtube.com/"

    def __init__(
        self,
        query: str = DEFAULT_QUERY,
        per_page: int = DEFAULT_PER_PAGE,
        page: int = 1,
        category_slugs: Optional[tuple[str, ...]] = None,
    ):
        self.query = (query or DEFAULT_QUERY).strip() or DEFAULT_QUERY
        # RedTube API uses page size implicitly (~20); we still pass page.
        self.per_page = max(1, min(int(per_page or DEFAULT_PER_PAGE), 60))
        self.page = max(1, int(page or 1))
        self.category_slugs = tuple(category_slugs or ())

    def fetch_candidates(self) -> list[VideoCandidate]:
        params = urlencode(
            {
                "data": "redtube.Videos.searchVideos",
                "output": "json",
                "search": self.query,
                "thumbsize": "big",
                "page": self.page,
            }
        )
        url = f"{self.search_url}?{params}"
        logger.info("[%s] GET %s", self.source_name, url)
        payload = _http_get_json(url)
        rows = payload.get("videos") or []
        candidates: list[VideoCandidate] = []
        for entry in rows[: self.per_page]:
            row = entry.get("video") if isinstance(entry, dict) else None
            if not isinstance(row, dict):
                continue
            video_id = str(row.get("video_id") or row.get("id") or "").strip()
            title = str(row.get("title") or "").strip()
            source_url = str(row.get("url") or "").strip()
            raw_embed = str(row.get("embed_url") or "").strip() or None
            thumbnail_url = str(row.get("default_thumb") or row.get("thumb") or "").strip() or None
            if not video_id:
                video_id = extract_redtube_id(source_url, raw_embed) or ""
            if not source_url and video_id:
                source_url = f"https://www.redtube.com/{video_id}"
            # Always use the official non-expiring embed — never store signed CDN streams.
            embed_url = (
                build_redtube_embed_url(video_id)
                or build_redtube_embed_url(raw_embed or "")
                or build_redtube_embed_url(source_url)
            )
            if not title or not source_url:
                continue

            tags = row.get("tags") or []
            tag_names = []
            if isinstance(tags, list):
                for tag in tags:
                    if isinstance(tag, dict):
                        tag_names.append(tag.get("tag_name") or tag.get("name"))
                    else:
                        tag_names.append(tag)
            categories = _categories_text(tag_names)
            description_bits = [f"RedTube ID: {video_id}"] if video_id else []
            if categories:
                description_bits.append(f"Categories: {categories}")
            if self.query:
                description_bits.append(f"Search: {self.query}")

            stream_url, embed_url, _ = normalize_redtube_playback(
                source_url=source_url,
                stream_url=None,
                embed_url=embed_url,
            )

            candidates.append(
                VideoCandidate(
                    source_name=self.source_name,
                    source_url=source_url,
                    title=title,
                    description=" | ".join(description_bits),
                    thumbnail_url=thumbnail_url,
                    stream_url=stream_url,
                    embed_url=embed_url,
                    category_slugs=self.category_slugs,
                )
            )
        logger.info("[%s] parsed candidates=%s", self.source_name, len(candidates))
        return candidates


def ingest_api_candidates(
    repository: Repository,
    *,
    query: str = DEFAULT_QUERY,
    per_page: int = DEFAULT_PER_PAGE,
    page: int = 1,
    category_slugs: Optional[list[str]] = None,
    category_names: Optional[dict[str, str]] = None,
    providers: Optional[list[str]] = None,
) -> dict[str, int]:
    """
    Pull videos from EPorner + RedTube APIs and insert into videos as pending Discover items.
    Dedupes by source_url (existing videos table rows are skipped).
    """
    totals = {
        "fetched": 0,
        "inserted": 0,
        "skipped_existing": 0,
        "rejected": 0,
        "failed": 0,
    }
    slugs = tuple(category_slugs or [])
    names = dict(category_names or {})
    allowed = {p.lower() for p in (providers or ["eporner", "redtube"])}
    fetchers = []
    if "eporner" in allowed:
        fetchers.append(
            EpornerApiFetcher(query=query, per_page=per_page, page=page, category_slugs=slugs)
        )
    if "redtube" in allowed:
        fetchers.append(
            RedtubeApiFetcher(query=query, per_page=per_page, page=page, category_slugs=slugs)
        )
    if not fetchers:
        logger.info("API fetchers skipped — no enabled API providers in %s", sorted(allowed))
        return totals

    for fetcher in fetchers:
        run_id: Optional[str] = None
        try:
            run_id = repository.begin_run(fetcher.source_name)
        except Exception:
            logger.exception("[%s] Failed to create scrape_runs row", fetcher.source_name)

        inserted = skipped = rejected = failed = fetched = 0
        try:
            candidates = fetcher.fetch_candidates()
            fetched = len(candidates)
            for candidate in candidates:
                try:
                    if repository.source_exists(candidate.source_url):
                        skipped += 1
                        continue
                    reason = rejection_reason(candidate)
                    if reason:
                        rejected += 1
                        logger.warning(
                            "[%s] Rejected %s: %s",
                            fetcher.source_name,
                            candidate.source_url,
                            reason,
                        )
                        continue
                    repository.insert_candidate(
                        candidate,
                        category_slugs=list(slugs),
                        category_names=names,
                    )
                    inserted += 1
                except Exception:
                    failed += 1
                    logger.exception(
                        "[%s] Failed inserting %s",
                        fetcher.source_name,
                        candidate.source_url,
                    )
        except Exception:
            failed += 1
            logger.exception("[%s] API fetch failed", fetcher.source_name)
        finally:
            if run_id:
                try:
                    repository.finish_run(
                        run_id,
                        discovered_count=fetched,
                        inserted_count=inserted,
                        rejected_count=rejected,
                        failed_count=failed,
                    )
                except Exception:
                    logger.exception("[%s] Failed to finalize scrape_runs row", fetcher.source_name)

        logger.info(
            "[%s] API ingest finished fetched=%s inserted=%s skipped_existing=%s rejected=%s failed=%s",
            fetcher.source_name,
            fetched,
            inserted,
            skipped,
            rejected,
            failed,
        )
        totals["fetched"] += fetched
        totals["inserted"] += inserted
        totals["skipped_existing"] += skipped
        totals["rejected"] += rejected
        totals["failed"] += failed

    return totals
