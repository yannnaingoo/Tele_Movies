"""EPorner URL helpers — prefer official embeds over CDN streams."""

from __future__ import annotations

import re
from typing import Optional
from urllib.parse import urlparse

EPORNER_HOST_RE = re.compile(r"(?:^|\.)eporner\.com$", re.I)
EPORNER_ID_RE = re.compile(
    r"(?:/embed/|/video-|/hd-porn/|/video/)(?P<id>[a-zA-Z0-9]+)(?:/|$|\?)",
    re.I,
)


def _hostname(url: str) -> str:
    try:
        return (urlparse(url).hostname or "").lower()
    except Exception:
        return ""


def is_eporner_url(value: Optional[str]) -> bool:
    if not value or not str(value).strip():
        return False
    raw = str(value).strip()
    host = _hostname(raw)
    if host:
        host = host[4:] if host.startswith("www.") else host
        return bool(EPORNER_HOST_RE.search(host))
    return "eporner.com" in raw.lower()


def extract_eporner_id(*candidates: Optional[str]) -> Optional[str]:
    for candidate in candidates:
        if not candidate or not str(candidate).strip():
            continue
        raw = str(candidate).strip()
        if not is_eporner_url(raw) and "eporner" not in raw.lower():
            continue
        match = EPORNER_ID_RE.search(raw)
        if match:
            return match.group("id")
    return None


def build_eporner_embed_url(*candidates: Optional[str]) -> Optional[str]:
    for candidate in candidates:
        if not candidate:
            continue
        raw = str(candidate).strip()
        if re.fullmatch(r"[a-zA-Z0-9]+", raw):
            return f"https://www.eporner.com/embed/{raw}/"
    video_id = extract_eporner_id(*candidates)
    if not video_id:
        return None
    return f"https://www.eporner.com/embed/{video_id}/"


def normalize_eporner_playback(
    *,
    source_url: Optional[str] = None,
    stream_url: Optional[str] = None,
    embed_url: Optional[str] = None,
) -> tuple[Optional[str], Optional[str], bool]:
    related = (source_url, stream_url, embed_url)
    is_ep = any(is_eporner_url(v) for v in related)
    if not is_ep:
        return stream_url, embed_url, False
    stable = build_eporner_embed_url(source_url, embed_url, stream_url)
    if not stable and embed_url and "/embed/" in embed_url:
        stable = embed_url
    return None, stable or embed_url, True
