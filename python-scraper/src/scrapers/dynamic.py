import logging
import re
from typing import Any, Optional
from urllib.parse import urlparse
from bs4 import BeautifulSoup
from src.models import VideoCandidate
from src.scrapers.base import AuthorizedSourceScraper, BATCH_LIMIT

logger = logging.getLogger(__name__)

# Drop obvious non-video chrome links when selectors are broad (e.g. bare a[href]).
JUNK_PATH_RE = re.compile(
    r"(account|login|register|signup|signin|tag/|category/|blog|live/?$|search|about|contact|privacy|terms|/css|/js|feed|wp-admin|favicon|mailto:|javascript:)",
    re.I,
)


def _as_str(value: Any) -> Optional[str]:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


class DynamicSourceScraper(AuthorizedSourceScraper):
    """Generic CSS-selector scraper driven by a scraper_sources row."""

    def __init__(
        self,
        *,
        source_name: str,
        listing_url: str,
        selectors: dict[str, Any],
        max_detail_pages: int = BATCH_LIMIT,
        source_id: Optional[str] = None,
    ):
        self.source_name = source_name
        self.listing_url = listing_url
        self.max_detail_pages = max(1, min(int(max_detail_pages or BATCH_LIMIT), BATCH_LIMIT))
        self.selectors = selectors or {}
        self.source_id = source_id
        self.listing_cfg = dict(self.selectors.get("listing") or {})
        self.detail_cfg = dict(self.selectors.get("detail") or {})
        self.fallbacks = dict(self.selectors.get("fallbacks") or {})

    @classmethod
    def from_row(cls, row: dict[str, Any]) -> "DynamicSourceScraper":
        return cls(
            source_name=row["name"],
            listing_url=row["listing_url"],
            selectors=row.get("selectors") or {},
            max_detail_pages=row.get("max_detail_pages") or BATCH_LIMIT,
            source_id=row.get("id"),
        )

    def extract_listing_urls(self, soup: BeautifulSoup) -> list[str]:
        item_selector = _as_str(self.listing_cfg.get("item_selector"))
        if not item_selector:
            logger.error("[%s] Missing listing.item_selector", self.source_name)
            return []

        link_attr = _as_str(self.listing_cfg.get("link_attr")) or "href"
        url_regex = _as_str(self.listing_cfg.get("url_regex"))
        url_template = _as_str(self.listing_cfg.get("url_template"))
        same_host_only = bool(self.listing_cfg.get("same_host_only", True))
        path_regex = _as_str(self.listing_cfg.get("path_regex"))
        compiled_url = None
        compiled_path = None
        try:
            compiled_url = re.compile(url_regex) if url_regex else None
        except re.error:
            logger.exception("[%s] Invalid url_regex=%r", self.source_name, url_regex)
            return []
        try:
            compiled_path = re.compile(path_regex) if path_regex else None
        except re.error:
            logger.exception("[%s] Invalid path_regex=%r", self.source_name, path_regex)
            return []

        stats = {
            "nodes": 0,
            "empty_attr": 0,
            "regex_miss": 0,
            "host_filtered": 0,
            "path_filtered": 0,
            "junk_filtered": 0,
            "kept": 0,
        }

        urls: list[str] = []
        try:
            nodes = soup.select(item_selector)
        except Exception:
            logger.exception("[%s] Invalid listing item_selector: %s", self.source_name, item_selector)
            return []

        stats["nodes"] = len(nodes)
        logger.info(
            "[%s] Listing selector %r matched %s nodes (link_attr=%s url_regex=%r path_regex=%r same_host=%s)",
            self.source_name,
            item_selector,
            stats["nodes"],
            link_attr,
            url_regex,
            path_regex,
            same_host_only,
        )
        if stats["nodes"] == 0:
            logger.warning("[%s] Selector matched 0 nodes — adjust Item CSS selector", self.source_name)

        for node in nodes:
            raw = node.get(link_attr) if hasattr(node, "get") else None
            if raw is None and link_attr == "href":
                raw = node.get("href")
            raw = _as_str(raw)
            if not raw:
                stats["empty_attr"] += 1
                continue

            candidate = raw
            if compiled_url:
                match = compiled_url.search(raw)
                if not match:
                    stats["regex_miss"] += 1
                    continue
                if url_template:
                    candidate = url_template
                    for index, group in enumerate(match.groups(), start=1):
                        candidate = candidate.replace(f"{{{index}}}", group or "")
                    candidate = candidate.replace("{0}", match.group(0))
                else:
                    candidate = match.group(1) if match.lastindex else match.group(0)

            absolute = self.absolute(self.listing_url, candidate)
            if not absolute:
                stats["empty_attr"] += 1
                continue
            if same_host_only and not self.same_host(self.listing_url, absolute):
                stats["host_filtered"] += 1
                continue
            if compiled_path:
                path = urlparse(absolute).path or "/"
                if not compiled_path.match(path):
                    stats["path_filtered"] += 1
                    continue
            # Soft filter for overly broad selectors (no path/url regex configured).
            if not compiled_path and not compiled_url:
                path_and_query = (urlparse(absolute).path or "") + "?" + (urlparse(absolute).query or "")
                if JUNK_PATH_RE.search(path_and_query) or absolute.rstrip("/") == self.listing_url.rstrip("/"):
                    stats["junk_filtered"] += 1
                    continue

            urls.append(absolute.rstrip("/") + "/" if compiled_path and path_regex and path_regex.endswith("/?$") else absolute)
            stats["kept"] += 1

        normalized: list[str] = []
        for url in urls:
            if path_regex and "\\d+" in path_regex:
                parsed = urlparse(url)
                path = parsed.path.rstrip("/") + "/"
                normalized.append(f"{parsed.scheme}://{parsed.netloc}{path}")
            else:
                normalized.append(url)

        deduped = list(dict.fromkeys(normalized))
        logger.info(
            "[%s] Listing URL extraction stats=%s unique_urls=%s samples=%s",
            self.source_name,
            stats,
            len(deduped),
            deduped[:5],
        )
        if stats["nodes"] and not deduped:
            logger.warning(
                "[%s] All %s selector matches were filtered out (regex_miss=%s host=%s path=%s junk=%s empty=%s)",
                self.source_name,
                stats["nodes"],
                stats["regex_miss"],
                stats["host_filtered"],
                stats["path_filtered"],
                stats["junk_filtered"],
                stats["empty_attr"],
            )
        return deduped

    def resolve_field(self, soup: BeautifulSoup, selector: Optional[str], attr: Optional[str] = None) -> Optional[str]:
        selector = _as_str(selector)
        if not selector:
            return None
        try:
            node = soup.select_one(selector)
        except Exception:
            logger.warning("[%s] Invalid selector %s", self.source_name, selector)
            return None
        if not node:
            return None
        attr_name = _as_str(attr)
        if attr_name:
            value = node.get(attr_name)
            return _as_str(value)
        if node.name == "meta":
            return _as_str(node.get("content") or node.get("value"))
        return self.text(node) or None

    def extract_detail(self, soup: BeautifulSoup, url: str) -> Optional[VideoCandidate]:
        title = self.resolve_field(soup, self.detail_cfg.get("title_selector"), self.detail_cfg.get("title_attr"))
        title_source = "selector"
        if not title:
            title = self.first_meta(soup, "meta[property='og:title']", "meta[name='twitter:title']")
            title_source = "meta-fallback" if title else title_source
        if not title and soup.title:
            title = soup.title.get_text(" ", strip=True).split(" - ")[0].strip()
            title_source = "document-title" if title else title_source
        if not title:
            logger.warning("[%s] Missing title on %s", self.source_name, url)
            return None

        description = self.resolve_field(
            soup,
            self.detail_cfg.get("description_selector"),
            self.detail_cfg.get("description_attr"),
        ) or ""

        thumbnail = self.resolve_field(
            soup,
            self.detail_cfg.get("thumbnail_selector"),
            self.detail_cfg.get("thumbnail_attr"),
        )
        thumbnail = self.absolute(url, thumbnail)
        thumb_source = "selector" if thumbnail else None
        if not thumbnail and self.fallbacks.get("thumbnail_heuristics", True):
            thumbnail = self.extract_thumbnail(soup, url)
            thumb_source = "heuristics" if thumbnail else None

        stream_url = self.absolute(
            url,
            self.resolve_field(soup, self.detail_cfg.get("stream_selector"), self.detail_cfg.get("stream_attr")),
        )
        embed_url = self.absolute(
            url,
            self.resolve_field(soup, self.detail_cfg.get("embed_selector"), self.detail_cfg.get("embed_attr")),
        )
        playback_source = "selector" if (stream_url or embed_url) else None
        if (not stream_url or not embed_url) and self.fallbacks.get("playback_heuristics", True):
            heuristic_stream, heuristic_embed = self.extract_playback(soup, url, html=str(soup))
            if not stream_url and heuristic_stream:
                stream_url = heuristic_stream
                playback_source = "heuristics"
            if not embed_url and heuristic_embed:
                embed_url = heuristic_embed
                playback_source = playback_source or "heuristics"

        if not (stream_url or embed_url):
            logger.warning(
                "[%s] No playback URL for %s (title=%r stream_selector=%r embed_selector=%r)",
                self.source_name,
                url,
                title[:80],
                self.detail_cfg.get("stream_selector"),
                self.detail_cfg.get("embed_selector"),
            )

        logger.info(
            "[%s] Parsed '%s' title=%s thumb=%s playback=%s stream=%s embed=%s",
            self.source_name,
            title[:80],
            title_source,
            thumb_source,
            playback_source,
            bool(stream_url),
            bool(embed_url),
        )

        return VideoCandidate(
            self.source_name,
            url,
            title,
            description,
            thumbnail,
            stream_url,
            embed_url,
        )
