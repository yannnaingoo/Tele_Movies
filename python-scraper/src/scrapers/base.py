from abc import ABC, abstractmethod
from typing import Optional
import logging
import re
import httpx
from bs4 import BeautifulSoup
from urllib.parse import urljoin, urlparse
from src.models import VideoCandidate
from src.extractors.redtube import is_redtube_url, normalize_redtube_playback
from src.extractors.eporner import is_eporner_url, normalize_eporner_playback
from src.extractors.tube_normalize import is_xvideos_family_url, normalize_xvideos_family_playback

logger = logging.getLogger(__name__)

# Hard cap: never scrape more than this many detail pages per source run.
BATCH_LIMIT = 5

PLAYBACK_URL_RE = re.compile(
    r"""(?P<url>https?://[^\s"'<>]+(?:\.m3u8|\.mp4)(?:\?[^\s"'<>]*)?)""",
    re.I,
)
PROTOCOL_RELATIVE_MEDIA_RE = re.compile(
    r"""(?P<url>//[^\s"'<>]+(?:\.m3u8|\.mp4)(?:\?[^\s"'<>]*)?)""",
    re.I,
)
SET_VIDEO_URL_RE = re.compile(
    r"""html5player\.setVideoUrl(?:High|Low)\(["'](?P<url>https?://[^"']+)["']""",
    re.I,
)
IFRAME_SRC_RE = re.compile(
    r"""<iframe[^>]+(?:src|data-src)=["'](?P<url>https?://[^"']+)["']""",
    re.I,
)


class AuthorizedSourceScraper(ABC):
    source_name: str
    listing_url: str
    max_detail_pages: int = BATCH_LIMIT

    @abstractmethod
    def extract_listing_urls(self, soup: BeautifulSoup) -> list[str]: ...

    @abstractmethod
    def extract_detail(self, soup: BeautifulSoup, url: str) -> Optional[VideoCandidate]: ...

    def scrape(self) -> list[VideoCandidate]:
        """Legacy helper: discover + scrape up to batch limit (prefer queue-based process())."""
        urls = self.discover_listing_urls()[: max(1, min(int(self.max_detail_pages or BATCH_LIMIT), BATCH_LIMIT))]
        candidates: list[VideoCandidate] = []
        for url in urls:
            candidate = self.scrape_detail(url)
            if candidate:
                candidates.append(candidate)
        return candidates

    def discover_listing_urls(self) -> list[str]:
        headers = {"User-Agent": "LicensedVideoPublisher/1.0 (+operator contact)"}
        with httpx.Client(headers=headers, follow_redirects=True, timeout=30) as client:
            logger.info("[%s] Fetching listing %s", self.source_name, self.listing_url)
            try:
                listing_response = client.get(self.listing_url)
                listing_response.raise_for_status()
            except httpx.HTTPError as exc:
                logger.error("[%s] Listing fetch failed: %s", self.source_name, exc)
                return []
            listing = BeautifulSoup(listing_response.text, "html.parser")
            urls = self.extract_listing_urls(listing)
            logger.info("[%s] Discovered %s listing URLs", self.source_name, len(urls))
            return urls

    def scrape_detail(self, url: str) -> Optional[VideoCandidate]:
        headers = {"User-Agent": "LicensedVideoPublisher/1.0 (+operator contact)"}
        with httpx.Client(headers=headers, follow_redirects=True, timeout=30) as client:
            try:
                response = client.get(url)
                response.raise_for_status()
                candidate = self.extract_detail(BeautifulSoup(response.text, "html.parser"), url)
                if not candidate:
                    logger.warning("[%s] No candidate parsed from %s", self.source_name, url)
                    return None
                if not (candidate.stream_url or candidate.embed_url):
                    logger.warning(
                        "[%s] Parsed '%s' from %s but missing playback URL",
                        self.source_name,
                        candidate.title,
                        url,
                    )
                else:
                    logger.info(
                        "[%s] Parsed '%s' stream=%s embed=%s",
                        self.source_name,
                        candidate.title,
                        bool(candidate.stream_url),
                        bool(candidate.embed_url),
                    )
                return candidate
            except httpx.HTTPError as exc:
                logger.warning("[%s] HTTP error for %s: %s", self.source_name, url, exc)
                return None
            except Exception:
                logger.exception("[%s] Failed parsing %s", self.source_name, url)
                return None

    @staticmethod
    def absolute(base: str, value: Optional[str]) -> Optional[str]:
        if not value:
            return None
        value = value.strip()
        if value.startswith("//"):
            scheme = urlparse(base).scheme or "https"
            return f"{scheme}:{value}"
        return urljoin(base, value)

    @staticmethod
    def text(node) -> str:
        return node.get_text(" ", strip=True) if node else ""

    @classmethod
    def first_meta(cls, soup: BeautifulSoup, *selectors: str) -> Optional[str]:
        for selector in selectors:
            node = soup.select_one(selector)
            if not node:
                continue
            content = (node.get("content") or node.get("value") or "").strip()
            if content:
                return content
        return None

    @classmethod
    def extract_playback(cls, soup: BeautifulSoup, page_url: str, html: str = "") -> tuple[Optional[str], Optional[str]]:
        """Return (stream_url, embed_url) with several HTML fallbacks."""
        stream_url = None
        embed_url = None

        video = soup.select_one("video[data-original-src], video source[src], video[src]")
        if video:
            raw = video.get("data-original-src") or video.get("src")
            if not raw and video.name != "source":
                source = video.select_one("source[src]")
                raw = source.get("src") if source else None
            stream_url = cls.absolute(page_url, raw)

        for iframe in soup.select("iframe[src], iframe[data-src]"):
            raw = iframe.get("src") or iframe.get("data-src")
            if raw and not raw.startswith("about:"):
                embed_url = cls.absolute(page_url, raw)
                break

        if not embed_url:
            embed_meta = cls.first_meta(
                soup,
                "meta[itemprop='embedURL']",
                "meta[property='og:video:url']",
                "meta[property='og:video']",
                "meta[property='og:video:secure_url']",
            )
            embed_url = cls.absolute(page_url, embed_meta)

        body = html or str(soup)
        if not stream_url:
            match = SET_VIDEO_URL_RE.search(body) or PLAYBACK_URL_RE.search(body)
            if match:
                stream_url = match.group("url")
            else:
                rel = PROTOCOL_RELATIVE_MEDIA_RE.search(body)
                if rel:
                    stream_url = cls.absolute(page_url, rel.group("url"))
        if not embed_url:
            match = IFRAME_SRC_RE.search(body)
            if match:
                embed_url = match.group("url")

        # Aggregator sites often ship a tiny WP trailer MP4 alongside a full
        # offsite embed (xnxx/xvideos/…). Prefer the embed for full-length play.
        if stream_url and embed_url and cls._is_likely_trailer_stream(stream_url, embed_url, page_url):
            logger.info(
                "Demoting trailer stream in favor of embed: stream=%s embed=%s",
                stream_url,
                embed_url,
            )
            stream_url = None

        # RedTube signed CDN MP4/HLS links expire — keep only the official embed.
        if is_redtube_url(page_url) or is_redtube_url(embed_url) or is_redtube_url(stream_url):
            stream_url, embed_url, _ = normalize_redtube_playback(
                source_url=page_url,
                stream_url=stream_url,
                embed_url=embed_url,
            )
            logger.info("Normalized RedTube playback to stable embed: %s", embed_url)

        if is_eporner_url(page_url) or is_eporner_url(embed_url) or is_eporner_url(stream_url):
            stream_url, embed_url, _ = normalize_eporner_playback(
                source_url=page_url,
                stream_url=stream_url,
                embed_url=embed_url,
            )
            logger.info("Normalized EPorner playback to stable embed: %s", embed_url)

        if (
            is_xvideos_family_url(page_url)
            or is_xvideos_family_url(embed_url)
            or is_xvideos_family_url(stream_url)
        ):
            stream_url, embed_url, _ = normalize_xvideos_family_playback(
                source_url=page_url,
                stream_url=stream_url,
                embed_url=embed_url,
            )
            logger.info("Normalized XVideos/XNXX playback to stable embed: %s", embed_url)

        return stream_url, embed_url

    @staticmethod
    def _is_likely_trailer_stream(stream_url: str, embed_url: str, page_url: str) -> bool:
        try:
            stream = urlparse(stream_url)
            embed = urlparse(embed_url)
            page = urlparse(page_url)
        except Exception:
            return False
        embed_key = f"{(embed.hostname or '').lower()}{(embed.path or '').lower()}"
        is_adult_embed = bool(
            re.search(
                r"xnxx|xvideos|redtube|eporner|pornhub|spankbang|xhamster|embed\.|embedframe|/embed/",
                embed_key,
            )
        )
        path = (stream.path or "").lower()
        is_wp_upload = "/wp-content/uploads/" in path
        named_teaser = bool(re.search(r"trailer|preview|teaser|sample|promo", path))
        same_host_as_page = bool(stream.hostname and page.hostname and stream.hostname == page.hostname)
        return is_adult_embed and (is_wp_upload or named_teaser or same_host_as_page)

    @classmethod
    def extract_thumbnail(cls, soup: BeautifulSoup, page_url: str) -> Optional[str]:
        """Prefer player poster / schema thumbnail, then Open Graph / Twitter images."""
        candidates: list[Optional[str]] = []

        video = soup.select_one("video#myVideo[poster], video[poster], video")
        if video and video.get("poster"):
            candidates.append(video.get("poster"))

        for selector in (
            "meta[itemprop='thumbnailUrl']",
            "meta[property='og:image']",
            "meta[property='og:image:secure_url']",
            "meta[name='twitter:image']",
            "link[rel='image_src']",
        ):
            node = soup.select_one(selector)
            if not node:
                continue
            value = (node.get("content") or node.get("href") or "").strip()
            if value:
                candidates.append(value)

        for img in soup.select(
            ".video-thumbnail img[src], .responsive-player img[src], article img.wp-post-image[src], "
            "img.attachment-post-thumbnail[src], img[itemprop='thumbnailUrl'][src]"
        ):
            src = (img.get("src") or img.get("data-src") or "").strip()
            if src and not src.startswith("data:"):
                candidates.append(src)

        for raw in candidates:
            absolute = cls.absolute(page_url, raw)
            if not absolute:
                continue
            parsed = urlparse(absolute)
            if parsed.scheme in {"http", "https"} and parsed.netloc:
                return absolute
        return None

    @classmethod
    def same_host(cls, base: str, url: str) -> bool:
        try:
            return urlparse(url).netloc == urlparse(base).netloc
        except Exception:
            return False
