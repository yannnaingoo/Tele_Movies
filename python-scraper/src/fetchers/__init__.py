"""Standalone API-based video fetchers (EPorner, RedTube)."""

from src.fetchers.api_video_fetcher import (
    EpornerApiFetcher,
    RedtubeApiFetcher,
    ingest_api_candidates,
)

__all__ = [
    "EpornerApiFetcher",
    "RedtubeApiFetcher",
    "ingest_api_candidates",
]
