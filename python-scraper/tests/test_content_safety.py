from src.models import VideoCandidate
from src.services.content_safety import rejection_reason
import unittest


class ContentSafetyTests(unittest.TestCase):
    def test_blocks_minor_age_signal(self):
        self.assertTrue(
            rejection_reason(
                VideoCandidate("x", "https://example.com/a", "Schoolgirl video", stream_url="https://cdn.example.com/a.mp4")
            )
        )

    def test_allows_complete_neutral_candidate(self):
        self.assertIsNone(
            rejection_reason(
                VideoCandidate("x", "https://example.com/a", "Licensed title", stream_url="https://cdn.example.com/a.mp4")
            )
        )


if __name__ == "__main__":
    unittest.main()
