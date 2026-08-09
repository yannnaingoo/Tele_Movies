import unittest
from bs4 import BeautifulSoup
from src.scrapers.dynamic import DynamicSourceScraper


YAMA_LISTING = """
<html><body>
  <article><h2><a href="/19803/">Post A</a></h2></article>
  <article><h2><a href="/category/foo/">Skip</a></h2></article>
  <a rel="bookmark" href="https://yametsanda.com/20776/">Post B</a>
  <a href="https://other.example/1/">External</a>
</body></html>
"""

YAMA_DETAIL = """
<html><head>
  <meta property="og:image" content="https://yametsanda.com/thumb.jpg"/>
  <meta name="description" content="Desc"/>
</head><body>
  <h1 class="entry-title">Sample Title</h1>
  <iframe src="https://www.xnxx.com/embedframe/abc"></iframe>
</body></html>
"""

MMALL_LISTING = """
<html><body>
  <div class="video-card" onclick="location.href='view?id=8148'"></div>
  <div class="video-card" onclick="location.href='view?id=8147'"></div>
</body></html>
"""

MMALL_DETAIL = """
<html><head>
  <meta property="og:title" content="MM Title"/>
</head><body>
  <video id="myVideo" poster="https://cdn.example/poster.webp"
         data-original-src="https://cdn.example/video.mp4"></video>
</body></html>
"""

FALLBACK_DETAIL = """
<html><body>
  <h1>Fallback Film</h1>
  <script>const u = "https://cdn.example/clip.mp4";</script>
</body></html>
"""


def yama_scraper() -> DynamicSourceScraper:
    return DynamicSourceScraper.from_row(
        {
            "id": "00000000-0000-0000-0000-000000000001",
            "name": "yametsanda",
            "listing_url": "https://yametsanda.com/",
            "max_detail_pages": 10,
            "selectors": {
                "listing": {
                    "item_selector": "article a[href], a[rel='bookmark']",
                    "link_attr": "href",
                    "url_regex": None,
                    "url_template": None,
                    "same_host_only": True,
                    "path_regex": r"^/\d+/?$",
                },
                "detail": {
                    "title_selector": "h1.entry-title, h1",
                    "title_attr": None,
                    "description_selector": "meta[name=description]",
                    "description_attr": "content",
                    "thumbnail_selector": "meta[property='og:image']",
                    "thumbnail_attr": "content",
                    "stream_selector": "video source[src], video[src]",
                    "stream_attr": "src",
                    "embed_selector": "iframe[src]",
                    "embed_attr": "src",
                },
                "fallbacks": {"playback_heuristics": True, "thumbnail_heuristics": True},
            },
        }
    )


def mmall_scraper() -> DynamicSourceScraper:
    return DynamicSourceScraper.from_row(
        {
            "name": "mmallcar",
            "listing_url": "https://mmallcar.com/",
            "max_detail_pages": 10,
            "selectors": {
                "listing": {
                    "item_selector": ".video-card[onclick]",
                    "link_attr": "onclick",
                    "url_regex": r"view\?id=(\d+)",
                    "url_template": "view?id={1}",
                    "same_host_only": True,
                    "path_regex": None,
                },
                "detail": {
                    "title_selector": "meta[property='og:title']",
                    "title_attr": "content",
                    "description_selector": None,
                    "description_attr": None,
                    "thumbnail_selector": "video[poster]",
                    "thumbnail_attr": "poster",
                    "stream_selector": "video[data-original-src]",
                    "stream_attr": "data-original-src",
                    "embed_selector": "iframe[src]",
                    "embed_attr": "src",
                },
                "fallbacks": {"playback_heuristics": False, "thumbnail_heuristics": False},
            },
        }
    )


class DynamicScraperTests(unittest.TestCase):
    def test_listing_href_with_path_regex(self):
        urls = yama_scraper().extract_listing_urls(BeautifulSoup(YAMA_LISTING, "html.parser"))
        self.assertEqual(urls, ["https://yametsanda.com/19803/", "https://yametsanda.com/20776/"])

    def test_listing_onclick_regex_template(self):
        urls = mmall_scraper().extract_listing_urls(BeautifulSoup(MMALL_LISTING, "html.parser"))
        self.assertEqual(urls, ["https://mmallcar.com/view?id=8148", "https://mmallcar.com/view?id=8147"])

    def test_detail_attr_extraction(self):
        candidate = mmall_scraper().extract_detail(BeautifulSoup(MMALL_DETAIL, "html.parser"), "https://mmallcar.com/view?id=8148")
        self.assertIsNotNone(candidate)
        self.assertEqual(candidate.title, "MM Title")
        self.assertEqual(candidate.thumbnail_url, "https://cdn.example/poster.webp")
        self.assertEqual(candidate.stream_url, "https://cdn.example/video.mp4")
        self.assertIsNone(candidate.embed_url)

    def test_detail_yama_embed(self):
        candidate = yama_scraper().extract_detail(BeautifulSoup(YAMA_DETAIL, "html.parser"), "https://yametsanda.com/19803/")
        self.assertIsNotNone(candidate)
        self.assertEqual(candidate.title, "Sample Title")
        self.assertEqual(candidate.description, "Desc")
        self.assertEqual(candidate.thumbnail_url, "https://yametsanda.com/thumb.jpg")
        self.assertEqual(candidate.embed_url, "https://www.xnxx.com/embedframe/abc")

    def test_playback_heuristic_fallback(self):
        scraper = DynamicSourceScraper.from_row(
            {
                "name": "demo",
                "listing_url": "https://example.com/",
                "selectors": {
                    "listing": {"item_selector": "a", "link_attr": "href", "same_host_only": True},
                    "detail": {
                        "title_selector": "h1",
                        "stream_selector": "video[src]",
                        "stream_attr": "src",
                    },
                    "fallbacks": {"playback_heuristics": True, "thumbnail_heuristics": True},
                },
            }
        )
        candidate = scraper.extract_detail(BeautifulSoup(FALLBACK_DETAIL, "html.parser"), "https://example.com/a")
        self.assertIsNotNone(candidate)
        self.assertEqual(candidate.stream_url, "https://cdn.example/clip.mp4")

    def test_xnxx_listing_path_regex(self):
        html = """
        <html><body>
          <div class="mozaique">
            <a href="/video-abc123/title-one">One</a>
            <a href="/video-def456/title-two/">Two</a>
            <a href="/search/foo">Skip</a>
          </div>
        </body></html>
        """
        scraper = DynamicSourceScraper.from_row(
            {
                "name": "xnxx",
                "listing_url": "https://www.xnxx.com/hits/",
                "selectors": {
                    "listing": {
                        "item_selector": "div.mozaique a[href*='/video-'], a[href*='/video-']",
                        "link_attr": "href",
                        "same_host_only": True,
                        "path_regex": r"^/video-[^/]+(?:/.*)?$",
                    },
                    "detail": {"title_selector": "h1"},
                    "fallbacks": {"playback_heuristics": True, "thumbnail_heuristics": True},
                },
            }
        )
        urls = scraper.extract_listing_urls(BeautifulSoup(html, "html.parser"))
        self.assertEqual(
            urls,
            ["https://www.xnxx.com/video-abc123/title-one", "https://www.xnxx.com/video-def456/title-two/"],
        )

    def test_sxyprn_listing_and_protocol_relative_stream(self):
        listing = """
        <html><body>
          <div class="post_el_small"><a href="/post/abc123.html">A</a></div>
          <a href="/tag/foo">Skip</a>
        </body></html>
        """
        detail = """
        <html><head><meta property="og:title" content="Sxy Title"/></head>
        <body>
          <video poster="//cdn.example/p.jpg" src="//cdn.example/v.mp4"></video>
        </body></html>
        """
        scraper = DynamicSourceScraper.from_row(
            {
                "name": "sxyprn",
                "listing_url": "https://sxyprn.com/",
                "selectors": {
                    "listing": {
                        "item_selector": ".post_el_small a[href*='/post/'], a[href*='/post/']",
                        "link_attr": "href",
                        "same_host_only": True,
                        "path_regex": r"^/post/[^/]+\.html$",
                    },
                    "detail": {
                        "title_selector": "meta[property='og:title']",
                        "title_attr": "content",
                        "thumbnail_selector": "video[poster]",
                        "thumbnail_attr": "poster",
                        "stream_selector": "video[src], video source[src]",
                        "stream_attr": "src",
                    },
                    "fallbacks": {"playback_heuristics": True, "thumbnail_heuristics": True},
                },
            }
        )
        urls = scraper.extract_listing_urls(BeautifulSoup(listing, "html.parser"))
        self.assertEqual(urls, ["https://sxyprn.com/post/abc123.html"])
        candidate = scraper.extract_detail(BeautifulSoup(detail, "html.parser"), urls[0])
        self.assertIsNotNone(candidate)
        self.assertEqual(candidate.title, "Sxy Title")
        self.assertEqual(candidate.thumbnail_url, "https://cdn.example/p.jpg")
        self.assertEqual(candidate.stream_url, "https://cdn.example/v.mp4")

    def test_set_video_url_high_heuristic(self):
        html = """
        <html><head><meta property="og:title" content="XN Title"/></head>
        <body><script>
          html5player.setVideoUrlHigh('https://cdn.example/hi.mp4');
          html5player.setVideoUrlLow('https://cdn.example/lo.mp4');
        </script></body></html>
        """
        scraper = DynamicSourceScraper.from_row(
            {
                "name": "xnxx",
                "listing_url": "https://www.xnxx.com/hits/",
                "selectors": {
                    "listing": {"item_selector": "a", "link_attr": "href"},
                    "detail": {
                        "title_selector": "meta[property='og:title']",
                        "title_attr": "content",
                        "stream_selector": "video[src]",
                        "stream_attr": "src",
                    },
                    "fallbacks": {"playback_heuristics": True, "thumbnail_heuristics": True},
                },
            }
        )
        candidate = scraper.extract_detail(BeautifulSoup(html, "html.parser"), "https://www.xnxx.com/video-1/x")
        self.assertIsNotNone(candidate)
        self.assertEqual(candidate.stream_url, "https://cdn.example/hi.mp4")


if __name__ == "__main__":
    unittest.main()
