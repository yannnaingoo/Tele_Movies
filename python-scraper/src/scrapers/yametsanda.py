import logging
import re
from typing import Optional
from bs4 import BeautifulSoup
from src.models import VideoCandidate
from src.scrapers.base import AuthorizedSourceScraper

logger = logging.getLogger(__name__)

POST_PATH_RE = re.compile(r"^/\d+/?$")


class YametSandaScraper(AuthorizedSourceScraper):
    source_name = "yametsanda"
    listing_url = "https://yametsanda.com/"

    def extract_listing_urls(self, soup: BeautifulSoup) -> list[str]:
        urls: list[str] = []
        for a in soup.select("article a[href], h2 a[href], h3 a[href], .entry-title a[href], a[rel='bookmark']"):
            href = a.get("href")
            if not href:
                continue
            absolute = self.absolute(self.listing_url, href)
            if not absolute or not self.same_host(self.listing_url, absolute):
                continue
            path = absolute.replace(self.listing_url.rstrip("/"), "")
            # Prefer numeric WordPress post permalinks like /19803/
            if not POST_PATH_RE.match(path.split("?")[0]):
                continue
            urls.append(absolute.rstrip("/") + "/")
        deduped = list(dict.fromkeys(urls))
        logger.info("[%s] Listing selectors produced %s post URLs", self.source_name, len(deduped))
        return deduped

    def extract_detail(self, soup: BeautifulSoup, url: str) -> Optional[VideoCandidate]:
        title = (
            self.text(soup.select_one("h1.entry-title, h1"))
            or self.first_meta(soup, "meta[property='og:title']", "meta[name='twitter:title']")
            or ""
        ).strip()
        if not title:
            logger.warning("[%s] Missing title on %s", self.source_name, url)
            return None

        description = (
            self.first_meta(soup, "meta[name=description]", "meta[property='og:description']")
            or self.text(soup.select_one(".entry-content p, .post-content p, article p"))
            or ""
        )
        image = self.extract_thumbnail(soup, url)
        if not image:
            logger.warning("[%s] Missing thumbnail on %s", self.source_name, url)
        stream_url, embed_url = self.extract_playback(soup, url, html=str(soup))
        return VideoCandidate(
            self.source_name,
            url,
            title,
            description,
            image,
            stream_url,
            embed_url,
        )
