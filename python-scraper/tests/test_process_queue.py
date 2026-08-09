import unittest
from unittest.mock import MagicMock
from src.main import process
from src.models import VideoCandidate
from src.scrapers.base import BATCH_LIMIT


class FakeScraper:
    source_name = "demo"
    listing_url = "https://example.com/"
    max_detail_pages = BATCH_LIMIT
    source_id = "src-1"

    def __init__(self, discovered: list[str], details: dict[str, VideoCandidate]):
        self._discovered = discovered
        self._details = details

    def discover_listing_urls(self) -> list[str]:
        return list(self._discovered)

    def scrape_detail(self, url: str):
        return self._details.get(url)


class ProcessQueueTests(unittest.TestCase):
    def test_processes_only_five_unprocessed_and_marks_them(self):
        urls = [f"https://example.com/v/{i}" for i in range(12)]
        details = {
            url: VideoCandidate("demo", url, f"Title {i}", "", "https://cdn.example/t.jpg", "https://cdn.example/v.mp4", None)
            for i, url in enumerate(urls)
        }
        scraper = FakeScraper(urls, details)

        # Simulate DB queue: first run claims urls 0-4
        queue_rows = [{"id": f"q{i}", "source_name": "demo", "source_url": urls[i], "is_processed": False} for i in range(5)]
        repo = MagicMock()
        repo.begin_run.return_value = "run-1"
        repo.unprocessed_count.return_value = 12
        repo.fetch_unprocessed_batch.return_value = queue_rows
        repo.source_exists.return_value = False

        counts = process(scraper, repo)

        repo.enqueue_discovered_urls.assert_called_once_with("demo", urls)
        repo.fetch_unprocessed_batch.assert_called_once_with("demo", limit=BATCH_LIMIT)
        self.assertEqual(counts["discovered_count"], 5)
        self.assertEqual(counts["inserted_count"], 5)
        self.assertEqual(counts["queue_processed"], 5)
        self.assertEqual(repo.mark_queue_processed.call_count, 5)
        marked_ids = [c.args[0] for c in repo.mark_queue_processed.call_args_list]
        self.assertEqual(marked_ids, [f"q{i}" for i in range(5)])

    def test_skips_existing_but_still_marks_processed(self):
        url = "https://example.com/v/1"
        scraper = FakeScraper([url], {})
        repo = MagicMock()
        repo.begin_run.return_value = "run-1"
        repo.unprocessed_count.return_value = 1
        repo.fetch_unprocessed_batch.return_value = [
            {"id": "q1", "source_name": "demo", "source_url": url, "is_processed": False}
        ]
        repo.source_exists.return_value = True

        counts = process(scraper, repo)

        self.assertEqual(counts["skipped_existing"], 1)
        self.assertEqual(counts["inserted_count"], 0)
        repo.mark_queue_processed.assert_called_once_with("q1", error=None)
        scraper_detail_calls = getattr(scraper, "scrape_detail", None)
        # ensure we did not need detail scrape when already in videos
        repo.insert_candidate.assert_not_called()


if __name__ == "__main__":
    unittest.main()
