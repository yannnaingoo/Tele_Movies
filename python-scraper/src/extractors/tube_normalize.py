"""Normalize XVideos / XNXX playback to official embedframe URLs."""

from __future__ import annotations

import re
from typing import Optional
from urllib.parse import urlparse

XVIDEOS_HOST_RE = re.compile(r"(?:^|\.)xvideos\.com$", re.I)
XNXX_HOST_RE = re.compile(r"(?:^|\.)xnxx\.com$", re.I)
XVIDEOS_ID_RE = re.compile(r"/(?:embedframe|embed)/|(?:/video\.)(?P<id>[a-z0-9]+)", re.I)
# Separate clearer patterns
XVIDEOS_PATH_ID_RE = re.compile(r"/(?:video\.|embedframe/)(?P<id>[a-z0-9]+)", re.I)
XNXX_PATH_ID_RE = re.compile(r"/(?:video-|embedframe/)(?P<id>[a-z0-9]+)", re.I)


def _hostname(url: str) -> str:
    try:
        host = (urlparse(url).hostname or "").lower()
        return host[4:] if host.startswith("www.") else host
    except Exception:
        return ""


def is_xvideos_url(value: Optional[str]) -> bool:
    if not value or not str(value).strip():
        return False
    raw = str(value).strip()
    host = _hostname(raw)
    if host:
        return bool(XVIDEOS_HOST_RE.search(host))
    return "xvideos.com" in raw.lower()


def is_xnxx_url(value: Optional[str]) -> bool:
    if not value or not str(value).strip():
        return False
    raw = str(value).strip()
    host = _hostname(raw)
    if host:
        return bool(XNXX_HOST_RE.search(host))
    return "xnxx.com" in raw.lower()


def is_xvideos_family_url(value: Optional[str]) -> bool:
    return is_xvideos_url(value) or is_xnxx_url(value)


def extract_xvideos_family_id(*candidates: Optional[str]) -> Optional[tuple[str, str]]:
    for candidate in candidates:
        if not candidate or not str(candidate).strip():
            continue
        raw = str(candidate).strip()
        if is_xvideos_url(raw) or "xvideos" in raw.lower():
            match = XVIDEOS_PATH_ID_RE.search(raw)
            if match:
                return "xvideos", match.group("id").lower()
        if is_xnxx_url(raw) or "xnxx" in raw.lower():
            match = XNXX_PATH_ID_RE.search(raw)
            if match:
                return "xnxx", match.group("id").lower()
    return None


def build_xvideos_family_embed_url(*candidates: Optional[str]) -> Optional[str]:
    parsed = extract_xvideos_family_id(*candidates)
    if not parsed:
        return None
    site, video_id = parsed
    if site == "xvideos":
        return f"https://www.xvideos.com/embedframe/{video_id}"
    return f"https://www.xnxx.com/embedframe/{video_id}"


def normalize_xvideos_family_playback(
    *,
    source_url: Optional[str] = None,
    stream_url: Optional[str] = None,
    embed_url: Optional[str] = None,
) -> tuple[Optional[str], Optional[str], bool]:
    related = (source_url, stream_url, embed_url)
    is_family = any(is_xvideos_family_url(v) for v in related) or any(
        v and ("xvideos-cdn" in str(v).lower() or "xnxx-cdn" in str(v).lower()) for v in related
    )
    if not is_family:
        return stream_url, embed_url, False
    stable = build_xvideos_family_embed_url(source_url, embed_url, stream_url)
    if not stable and embed_url and "embedframe" in embed_url:
        stable = embed_url
    return None, stable or embed_url, True
