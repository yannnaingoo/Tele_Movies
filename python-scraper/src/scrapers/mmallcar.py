import logging
import re
from typing import Optional
from bs4 import BeautifulSoup
from src.models import VideoCandidate
from src.scrapers.base import AuthorizedSourceScraper

logger = logging.getLogger(__name__)

VIEW_ID_RE = re.compile(r"view\?id=(\d+)", re.I)


class MMAllCarScraper(AuthorizedSourceScraper):
    source_name = "mmallcar"
    listing_url = "https://mmallcar.com/"

    def extract_listing_urls(self, soup: BeautifulSoup) -> list[str]:
        urls: list[str] = []

        # Cards use onclick="location.href='view?id=8148'" instead of <a href>.
        for card in soup.select(".video-card[onclick], [onclick*='view?id=']"):
            onclick = card.get("onclick") or ""
            match = VIEW_ID_RE.search(onclick)
            if match:
                urls.append(self.absolute(self.listing_url, f"view?id={match.group(1)}"))

        # Fallback: any raw view?id=N references in markup.
        for match in VIEW_ID_RE.finditer(str(soup)):
            urls.append(self.absolute(self.listing_url, f"view?id={match.group(1)}"))

        for a in soup.select("a[href*='view?id=']"):
            href = a.get("href")
            if href:
                urls.append(self.absolute(self.listing_url, href))

        deduped = list(dict.fromkeys(urls))
        logger.info("[%s] Listing selectors produced %s view URLs", self.source_name, len(deduped))
        return deduped

    def extract_detail(self, soup: BeautifulSoup, url: str) -> Optional[VideoCandidate]:
        title = (
            self.first_meta(soup, "meta[property='og:title']", "meta[name='twitter:title']")
            or self.text(soup.select_one("h1.video-title, h2.video-title, .video-title, h1"))
            or (soup.title.get_text(" ", strip=True).split(" - ")[0] if soup.title else "")
        ).strip()
        if not title or title.lower() == "mmallcar":
            logger.warning("[%s] Missing usable title on %s", self.source_name, url)
            return None

        description = (
            self.first_meta(soup, "meta[name=description]", "meta[property='og:description']")
            or self.text(soup.select_one(".player-video-info, .video-description, .description"))
            or ""
        )
        video = soup.select_one("video#myVideo, video[data-original-src], video")
        image = self.extract_thumbnail(soup, url)
        if not image:
            logger.warning("[%s] Missing thumbnail on %s", self.source_name, url)

        stream_url, embed_url = self.extract_playback(soup, url, html=str(soup))
        # Prefer explicit data-original-src used by this site's player.
        if video and video.get("data-original-src"):
            stream_url = self.absolute(url, video.get("data-original-src"))

        return VideoCandidate(
            self.source_name,
            url,
            title,
            description,
            image,
            stream_url,
            embed_url,
        )
