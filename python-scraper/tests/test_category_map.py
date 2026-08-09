import unittest

from src.services.category_map import (
    CATEGORY_KEYWORDS,
    normalize_scrape_options,
    provider_listing_urls,
)


class CategoryMapTests(unittest.TestCase):
    def test_known_category_keyword(self):
        opts = normalize_scrape_options(category="Japanese", page=2, limit=10)
        self.assertEqual(opts.search_term, "japanese")
        self.assertEqual(opts.category_slug, "japanese")
        self.assertEqual(opts.page, 2)
        self.assertEqual(opts.limit, 10)

    def test_keyword_overrides_category(self):
        opts = normalize_scrape_options(category="Asian", keyword="milf japanese")
        self.assertEqual(opts.search_term, "milf japanese")

    def test_provider_urls(self):
        opts = normalize_scrape_options(category="asian", page=3)
        urls = provider_listing_urls(opts)
        self.assertIn("/search/asian/3", urls["xnxx"])
        self.assertIn("k=asian", urls["xvideos"])
        self.assertIn("p=2", urls["xvideos"])  # 0-based

    def test_3d_animation_alias(self):
        self.assertEqual(CATEGORY_KEYWORDS["3d-animation"], "3d animation")
        opts = normalize_scrape_options(category="3D Animation")
        self.assertEqual(opts.search_term, "3d animation")
        self.assertEqual(opts.category_slug, "3d-animation")

    def test_keyword_becomes_category_slug(self):
        opts = normalize_scrape_options(category="Asian", keyword="Japanese MILF")
        self.assertEqual(opts.search_term, "Japanese MILF")
        self.assertEqual(opts.category_label, "Japanese MILF")
        self.assertEqual(opts.category_slug, "japanese-milf")

    def test_custom_category_search_phrase(self):
        opts = normalize_scrape_options(category="office romance")
        self.assertEqual(opts.search_term, "office romance")
        self.assertEqual(opts.category_slug, "office-romance")

    def test_active_providers_filter(self):
        opts = normalize_scrape_options(active_providers=["XVideos", "xnxx", "unknown"])
        self.assertEqual(opts.active_providers, ("xvideos", "xnxx"))


if __name__ == "__main__":
    unittest.main()
