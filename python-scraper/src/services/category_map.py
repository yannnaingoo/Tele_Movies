"""Map site categories / keywords to provider search & listing URLs."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Optional
from urllib.parse import quote

# Admin category name/slug → search keyword used by provider APIs / listing paths.
CATEGORY_KEYWORDS: dict[str, str] = {
    "asian": "asian",
    "japanese": "japanese",
    "amateur": "amateur",
    "milf": "milf",
    "3d-animation": "3d animation",
    "3d animation": "3d animation",
    "myanmar": "myanmar",
    "action": "action",
    "drama": "drama",
    "comedy": "comedy",
    "romance": "romance",
    "horror": "horror",
}


@dataclass(frozen=True)
class ScrapeOptions:
    """Per-run scrape parameters from Admin / API trigger."""

    category: Optional[str] = None  # display name or slug
    keyword: Optional[str] = None  # free-text search override
    page: int = 1
    limit: int = 20
    # When true, skip HTML site scrapers and only run API / mapped search listings.
    api_only: bool = False
    # If set, only these providers run for this request (intersection with DB toggles).
    active_providers: Optional[tuple[str, ...]] = None

    @property
    def search_term(self) -> str:
        if self.keyword and self.keyword.strip():
            return self.keyword.strip()
        if self.category and self.category.strip():
            key = self.category.strip().lower()
            # Prefer exact key, then slugified key, else raw category as search phrase.
            slug = re.sub(r"[^a-z0-9]+", "-", key).strip("-")
            return CATEGORY_KEYWORDS.get(key) or CATEGORY_KEYWORDS.get(slug) or self.category.strip()
        return "asian"

    @property
    def category_label(self) -> Optional[str]:
        """Human label used for DB category name (keyword override wins)."""
        if self.keyword and self.keyword.strip():
            return self.keyword.strip()
        if self.category and self.category.strip():
            return self.category.strip()
        return None

    @property
    def category_slug(self) -> Optional[str]:
        label = self.category_label
        if not label:
            return None
        slug = re.sub(r"[^a-z0-9]+", "-", label.strip().lower()).strip("-")
        return slug or None


KNOWN_PROVIDERS = ("eporner", "redtube", "xnxx", "xvideos")


def provider_listing_urls(options: ScrapeOptions) -> dict[str, str]:
    """
    Build provider category/search listing URLs for HTML scrapers.

    Keys are scraper_sources.name values we can override for this run.
    """
    term = options.search_term
    page = max(1, int(options.page or 1))
    # XNXX uses 1-based path pages: /search/{term}/{page}
    xnxx_path = quote(term.replace(" ", "+"), safe="+")
    # XVideos uses 0-based `p` query (page 1 → p=0).
    xvideos_p = max(0, page - 1)
    return {
        "xnxx": f"https://www.xnxx.com/search/{xnxx_path}/{page}",
        "xvideos": f"https://www.xvideos.com/?k={quote(term)}&p={xvideos_p}",
        # EPorner / RedTube use JSON APIs — listing URLs for reference / future HTML use.
        "eporner": f"https://www.eporner.com/search/{quote(term)}/{page}/",
        "redtube": f"https://www.redtube.com/?search={quote(term)}&page={page}",
    }


def normalize_scrape_options(
    *,
    category: Optional[str] = None,
    keyword: Optional[str] = None,
    page: Optional[int] = None,
    limit: Optional[int] = None,
    api_only: Optional[bool] = None,
    active_providers: Optional[list[str]] = None,
) -> ScrapeOptions:
    providers: Optional[tuple[str, ...]] = None
    if active_providers:
        cleaned = []
        seen: set[str] = set()
        for item in active_providers:
            key = str(item or "").strip().lower()
            if not key or key in seen:
                continue
            if key not in KNOWN_PROVIDERS:
                continue
            seen.add(key)
            cleaned.append(key)
        providers = tuple(cleaned) if cleaned else None

    return ScrapeOptions(
        category=(category or None),
        keyword=(keyword or None),
        page=max(1, int(page or 1)),
        limit=max(1, min(int(limit or 20), 60)),
        api_only=bool(api_only) if api_only is not None else False,
        active_providers=providers,
    )
