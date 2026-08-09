import tempfile
import unittest
from pathlib import Path

from src.services.local_scrape_queue import LocalScrapeQueue


class LocalScrapeQueueTests(unittest.TestCase):
    def test_micro_batch_advances(self):
        with tempfile.TemporaryDirectory() as tmp:
            queue = LocalScrapeQueue(Path(tmp) / "q.sqlite")
            urls = [f"https://example.com/{i}" for i in range(12)]
            inserted = queue.enqueue("demo", urls)
            self.assertEqual(inserted, 12)
            self.assertEqual(queue.unprocessed_count("demo"), 12)

            batch1 = queue.fetch_batch("demo", limit=5)
            self.assertEqual(len(batch1), 5)
            for item in batch1:
                queue.mark_processed(item["id"])

            self.assertEqual(queue.unprocessed_count("demo"), 7)
            batch2 = queue.fetch_batch("demo", limit=5)
            self.assertEqual(len(batch2), 5)
            self.assertNotEqual(
                [b["source_url"] for b in batch1],
                [b["source_url"] for b in batch2],
            )


if __name__ == "__main__":
    unittest.main()
