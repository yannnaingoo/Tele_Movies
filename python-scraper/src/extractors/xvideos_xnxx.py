"""Extract metadata + stream URLs from XNXX / XVideos pages."""

from __future__ import annotations

import logging
import re
from dataclasses import asdict, dataclass
from typing import Any, Optional
from urllib.parse import urlparse

import httpx
from bs4 import BeautifulSoup

logger = logging.getLogger(__name__)

BROWSER_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/122.0.0.0 Safari/537.36"
)

SUPPORTED_HOSTS = (
    "xnxx.com",
    "www.xnxx.com",
    "m.xnxx.com",
    "xvideos.com",
    "www.xvideos.com",
    "m.xvideos.com",
)

SET_VIDEO_URL_HIGH_RE = re.compile(
    r"""html5player\.setVideoUrlHigh\(\s*['"](?P<url>https?://[^'"]+)['"]\s*\)""",
    re.I,
)
SET_VIDEO_URL_LOW_RE = re.compile(
    r"""html5player\.setVideoUrlLow\(\s*['"](?P<url>https?://[^'"]+)['"]\s*\)""",
    re.I,
)
SET_VIDEO_HLS_RE = re.compile(
    r"""html5player\.setVideoHLS\(\s*['"](?P<url>https?://[^'"]+)['"]\s*\)""",
    re.I,
)
SET_THUMB_RE = re.compile(
    r"""html5player\.setThumbUrl(?:Big)?\(\s*['"](?P<url>https?://[^'"]+)['"]\s*\)""",
    re.I,
)
DURATION_META_RE = re.compile(
    r"""(?:duration|video:duration|og:duration)['"]\s*(?:content|value)\s*=\s*['"](?P<sec>\d+)['"]""",
    re.I,
)
DURATION_JS_RE = re.compile(
    r"""html5player\.setVideoTitle\([^)]*\).*?set.*?Duration\(\s*['"]?(?P<sec>\d+)""",
    re.I | re.S,
)
DURATION_TEXT_RE = re.compile(
    r"""(?P<m>\d{1,2}):(?P<s>\d{2})(?:\s|$)|(?P<h>\d{1,2}):(?P<mm>\d{2}):(?P<ss>\d{2})"""
)
XNXX_ID_RE = re.compile(r"""/(?:video-|embedframe/)(?P<id>[a-z0-9]+)""", re.I)
# Newer XVideos URLs use alphanumeric ids: /video.uctiech4eff/slug
XVIDEOS_ID_RE = re.compile(r"""/(?:video\.|embedframe/)(?P<id>[a-z0-9]+)""", re.I)
REMOVED_MARKERS = (
    "this video has been deleted",
    "video not found",
    "page not found",
    "this video is no longer available",
    "content removed",
    "404 - not found",
)


@dataclass
class ExtractResult:
    title: Optional[str]
    thumbnail: Optional[str]
    duration: Optional[int]
    stream_url: Optional[str]
    embed_url: Optional[str]
    source: str  # "yt-dlp" | "html"
    page_url: str

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        # Keep public API fields only + source for debugging.
        return {
            "title": data["title"],
            "thumbnail": data["thumbnail"],
            "duration": data["duration"],
            "stream_url": data["stream_url"],
            "embed_url": data["embed_url"],
            "source": data["source"],
            "page_url": data["page_url"],
        }


class ExtractError(Exception):
    """Raised when a page cannot be extracted into playback metadata."""

    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def normalize_page_url(raw: str) -> str:
    value = (raw or "").strip()
    if not value:
        raise ExtractError("Missing url parameter", status_code=400)
    try:
        parsed = urlparse(value)
    except Exception as exc:  # noqa: BLE001
        raise ExtractError(f"Invalid URL: {exc}", status_code=400) from exc
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ExtractError("URL must be an absolute http(s) link", status_code=400)

    host = parsed.hostname.lower() if parsed.hostname else ""
    if not any(host == h or host.endswith("." + h.removeprefix("www.")) for h in SUPPORTED_HOSTS):
        # Allow bare xnxx.com / xvideos.com variants
        if "xnxx.com" not in host and "xvideos.com" not in host:
            raise ExtractError(
                "Only xnxx.com and xvideos.com URLs are supported",
                status_code=400,
            )
    return value


def _site_from_url(url: str) -> str:
    host = (urlparse(url).hostname or "").lower()
    if "xvideos" in host:
        return "xvideos"
    return "xnxx"


def build_embed_url(page_url: str, video_id: Optional[str] = None) -> Optional[str]:
    site = _site_from_url(page_url)
    vid = video_id
    if not vid:
        if site == "xvideos":
            match = XVIDEOS_ID_RE.search(page_url)
        else:
            match = XNXX_ID_RE.search(page_url)
        vid = match.group("id") if match else None
    if not vid:
        return None
    if site == "xvideos":
        return f"https://www.xvideos.com/embedframe/{vid}"
    return f"https://www.xnxx.com/embedframe/{vid}"


def _first_meta(soup: BeautifulSoup, *selectors: str) -> Optional[str]:
    for selector in selectors:
        node = soup.select_one(selector)
        if not node:
            continue
        content = (node.get("content") or node.get("value") or "").strip()
        if content:
            return content
    return None


def _parse_duration_seconds(raw: Optional[str]) -> Optional[int]:
    if not raw:
        return None
    text = str(raw).strip()
    if text.isdigit():
        return int(text)
    # HH:MM:SS or MM:SS
    parts = text.split(":")
    try:
        if len(parts) == 3:
            h, m, s = (int(p) for p in parts)
            return h * 3600 + m * 60 + s
        if len(parts) == 2:
            m, s = (int(p) for p in parts)
            return m * 60 + s
    except ValueError:
        return None
    return None


def _extract_with_ytdlp(page_url: str) -> ExtractResult:
    try:
        import yt_dlp  # type: ignore
    except ImportError as exc:
        raise ExtractError("yt-dlp is not installed", status_code=500) from exc

    opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "nocheckcertificate": True,
        "http_headers": {
            "User-Agent": BROWSER_UA,
            "Accept-Language": "en-US,en;q=0.9",
            "Referer": f"{urlparse(page_url).scheme}://{urlparse(page_url).netloc}/",
        },
    }

    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(page_url, download=False)

    if not info:
        raise ExtractError("yt-dlp returned no metadata", status_code=502)

    title = (info.get("title") or info.get("fulltitle") or "").strip() or None
    thumbnail = info.get("thumbnail") or None
    if not thumbnail and info.get("thumbnails"):
        thumbs = info["thumbnails"]
        if isinstance(thumbs, list) and thumbs:
            thumbnail = thumbs[-1].get("url") or thumbs[0].get("url")

    duration = info.get("duration")
    if duration is not None:
        try:
            duration = int(duration)
        except (TypeError, ValueError):
            duration = None

    stream_url = None
    # Prefer direct URL, then best http(s) format (mp4/hls).
    if info.get("url") and str(info["url"]).startswith("http"):
        stream_url = str(info["url"])
    formats = info.get("formats") or []
    if not stream_url and isinstance(formats, list):
        preferred: list[str] = []
        for fmt in formats:
            url = fmt.get("url")
            if not url or not str(url).startswith("http"):
                continue
            ext = (fmt.get("ext") or "").lower()
            protocol = (fmt.get("protocol") or "").lower()
            if "m3u8" in str(url).lower() or "m3u8" in protocol or ext == "m3u8":
                preferred.insert(0, str(url))
            elif ext in ("mp4", "webm") or "https" in protocol:
                preferred.append(str(url))
        if preferred:
            stream_url = preferred[0]

    video_id = str(info.get("id") or "").strip() or None
    embed_url = build_embed_url(page_url, video_id)

    if not stream_url and not embed_url:
        raise ExtractError("No stream or embed URL found via yt-dlp", status_code=502)

    return ExtractResult(
        title=title,
        thumbnail=thumbnail,
        duration=duration,
        stream_url=stream_url,
        embed_url=embed_url,
        source="yt-dlp",
        page_url=page_url,
    )


def _fetch_html(page_url: str) -> str:
    site = _site_from_url(page_url)
    referer = "https://www.xvideos.com/" if site == "xvideos" else "https://www.xnxx.com/"
    headers = {
        "User-Agent": BROWSER_UA,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Referer": referer,
        "Cache-Control": "no-cache",
    }
    try:
        with httpx.Client(headers=headers, follow_redirects=True, timeout=30.0) as client:
            response = client.get(page_url)
    except httpx.HTTPError as exc:
        raise ExtractError(f"Failed to fetch page: {exc}", status_code=502) from exc

    if response.status_code == 404:
        raise ExtractError("Video not found (404)", status_code=404)
    if response.status_code in (401, 403):
        raise ExtractError(
            f"Blocked by anti-bot protection (HTTP {response.status_code})",
            status_code=502,
        )
    if response.status_code >= 400:
        raise ExtractError(f"Upstream returned HTTP {response.status_code}", status_code=502)

    html = response.text
    lower = html.lower()
    if any(marker in lower for marker in REMOVED_MARKERS):
        raise ExtractError("Video has been removed or is unavailable", status_code=404)
    return html


def _extract_from_html(page_url: str, html: str) -> ExtractResult:
    soup = BeautifulSoup(html, "html.parser")

    title = _first_meta(soup, "meta[property='og:title']", "meta[name='twitter:title']")
    if not title:
        heading = soup.select_one("h1, #video-player-bg h2 strong, .video-title strong")
        if heading:
            title = heading.get_text(strip=True) or None
    if not title and soup.title and soup.title.string:
        title = soup.title.string.strip().split(" - ")[0].strip() or None

    thumbnail = _first_meta(
        soup,
        "meta[property='og:image']",
        "meta[property='og:image:secure_url']",
        "meta[name='twitter:image']",
    )
    thumb_js = SET_THUMB_RE.search(html)
    if not thumbnail and thumb_js:
        thumbnail = thumb_js.group("url")

    duration = _parse_duration_seconds(
        _first_meta(
            soup,
            "meta[property='og:duration']",
            "meta[itemprop='duration']",
            "meta[name='duration']",
        )
    )
    if duration is None:
        for pattern in (DURATION_META_RE, DURATION_JS_RE):
            match = pattern.search(html)
            if match and match.groupdict().get("sec"):
                duration = int(match.group("sec"))
                break

    stream_url = None
    for pattern in (SET_VIDEO_HLS_RE, SET_VIDEO_URL_HIGH_RE, SET_VIDEO_URL_LOW_RE):
        match = pattern.search(html)
        if match:
            stream_url = match.group("url")
            break

    embed_url = build_embed_url(page_url)
    if not stream_url and not embed_url:
        raise ExtractError("Could not extract stream or embed URL from page HTML", status_code=502)

    return ExtractResult(
        title=title,
        thumbnail=thumbnail,
        duration=duration,
        stream_url=stream_url,
        embed_url=embed_url,
        source="html",
        page_url=page_url,
    )


def extract_video(url: str, *, prefer_ytdlp: bool = True) -> ExtractResult:
    """
    Extract title/thumbnail/duration/stream/embed from an XNXX or XVideos URL.

    Tries yt-dlp first (better signed CDN URLs), then BeautifulSoup/regex HTML parsing.
    """
    page_url = normalize_page_url(url)
    errors: list[str] = []

    if prefer_ytdlp:
        try:
            return _extract_with_ytdlp(page_url)
        except ExtractError as exc:
            errors.append(f"yt-dlp: {exc.message}")
            logger.warning("yt-dlp extract failed for %s: %s", page_url, exc.message)
        except Exception as exc:  # noqa: BLE001
            errors.append(f"yt-dlp: {exc}")
            logger.warning("yt-dlp extract failed for %s: %s", page_url, exc)

    try:
        html = _fetch_html(page_url)
        return _extract_from_html(page_url, html)
    except ExtractError:
        raise
    except Exception as exc:  # noqa: BLE001
        errors.append(f"html: {exc}")
        raise ExtractError(
            "Extraction failed: " + "; ".join(errors) if errors else str(exc),
            status_code=502,
        ) from exc
