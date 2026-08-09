"""RedTube URL helpers — prefer stable embeds over signed CDN streams."""

from __future__ import annotations

import re
from typing import Optional
from urllib.parse import parse_qs, urlparse

REDTUBE_HOST_RE = re.compile(r"(?:^|\.)redtube\.com(?:\.br)?$", re.I)
REDTUBE_CDN_HOST_RE = re.compile(r"(?:^|\.)(?:rdtcdn|redtubecdn|rttcdn)\.com$", re.I)
PATH_ID_RE = re.compile(r"/(?P<id>\d+)/?(?:$|[?#])")
LOOSE_ID_RE = re.compile(r"(?:id=|redtube\.com(?:\.br)?/)(?P<id>\d+)", re.I)


def _hostname(url: str) -> str:
    try:
        return (urlparse(url).hostname or "").lower()
    except Exception:
        return ""


def is_redtube_host(hostname: str) -> bool:
    host = (hostname or "").lower()
    if host.startswith("www."):
        host = host[4:]
    return bool(REDTUBE_HOST_RE.search(host)) or host == "embed.redtube.com"


def is_redtube_url(value: Optional[str]) -> bool:
    if not value or not str(value).strip():
        return False
    raw = str(value).strip()
    host = _hostname(raw)
    if host:
        return is_redtube_host(host)
    return "redtube.com" in raw.lower()


def is_redtube_cdn_stream(value: Optional[str]) -> bool:
    if not value or not str(value).strip():
        return False
    raw = str(value).strip()
    host = _hostname(raw)
    if host:
        return bool(REDTUBE_CDN_HOST_RE.search(host)) or "rdtcdn" in host or "redtubecdn" in host
    return bool(re.search(r"rdtcdn|redtubecdn|rttcdn", raw, re.I))


def extract_redtube_id(*candidates: Optional[str]) -> Optional[str]:
    for candidate in candidates:
        if not candidate or not str(candidate).strip():
            continue
        raw = str(candidate).strip()
        try:
            parsed = urlparse(raw)
            host = (parsed.hostname or "").lower()
            if host and not is_redtube_host(host) and not is_redtube_cdn_stream(raw):
                if "redtube" not in raw.lower():
                    continue
            query = parse_qs(parsed.query)
            ids = query.get("id") or []
            if ids and str(ids[0]).isdigit():
                return str(ids[0])
            path_match = PATH_ID_RE.search(f"{parsed.path}{parsed.query and '?' + parsed.query or ''}")
            if path_match:
                return path_match.group("id")
            segments = [s for s in (parsed.path or "").split("/") if s]
            if segments and segments[-1].isdigit():
                return segments[-1]
        except Exception:
            pass
        loose = LOOSE_ID_RE.search(raw)
        if loose:
            return loose.group("id")
    return None


def build_redtube_embed_url(id_or_url: str) -> Optional[str]:
    raw = (id_or_url or "").strip()
    if not raw:
        return None
    video_id = raw if raw.isdigit() else extract_redtube_id(raw)
    if not video_id:
        return None
    return f"https://embed.redtube.com/?id={video_id}"


def normalize_redtube_playback(
    *,
    source_url: Optional[str] = None,
    stream_url: Optional[str] = None,
    embed_url: Optional[str] = None,
) -> tuple[Optional[str], Optional[str], bool]:
    """
    Return (stream_url, embed_url, is_redtube).
    RedTube CDN MP4/HLS links expire — always drop them in favor of the official embed.
    """
    related = (source_url, stream_url, embed_url)
    is_rt = any(is_redtube_url(v) for v in related) or any(is_redtube_cdn_stream(v) for v in related)
    if not is_rt:
        return stream_url, embed_url, False

    video_id = extract_redtube_id(source_url, embed_url, stream_url)
    stable = build_redtube_embed_url(video_id) if video_id else (
        build_redtube_embed_url(embed_url) if embed_url else None
    )
    return None, stable or embed_url, True
