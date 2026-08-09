import unittest
from unittest.mock import patch

from src.extractors.xvideos_xnxx import (
    ExtractError,
    _extract_from_html,
    build_embed_url,
    extract_video,
    normalize_page_url,
)

XNXX_HTML = """
<html>
<head>
  <meta property="og:title" content="Sample XNXX Title"/>
  <meta property="og:image" content="https://cdn.example/thumb.jpg"/>
  <meta property="og:duration" content="125"/>
</head>
<body>
  <h1>Sample XNXX Title</h1>
  <script>
    html5player.setVideoUrlHigh('https://cdn.example/hi.mp4?token=abc');
    html5player.setVideoUrlLow('https://cdn.example/lo.mp4');
    html5player.setVideoHLS('https://cdn.example/master.m3u8?e=1');
    html5player.setThumbUrlBig('https://cdn.example/thumb-big.jpg');
  </script>
</body>
</html>
"""

XVIDEOS_HTML = """
<html>
<head>
  <meta property="og:title" content="XVideos Clip"/>
  <meta property="og:image" content="https://cdn.example/xv.jpg"/>
</head>
<body>
  <script>
    html5player.setVideoUrlHigh('https://cdn.example/xv-hi.mp4');
  </script>
</body>
</html>
"""

REMOVED_HTML = """
<html><body><h1>This video has been deleted</h1></body></html>
"""


class ExtractorTests(unittest.TestCase):
    def test_normalize_rejects_unknown_host(self):
        with self.assertRaises(ExtractError):
            normalize_page_url("https://example.com/video")

    def test_build_embed_urls(self):
        self.assertEqual(
            build_embed_url("https://www.xnxx.com/video-18peqzde/title"),
            "https://www.xnxx.com/embedframe/18peqzde",
        )
        self.assertEqual(
            build_embed_url("https://www.xvideos.com/video.12345678/title"),
            "https://www.xvideos.com/embedframe/12345678",
        )

    def test_html_extract_prefers_hls(self):
        result = _extract_from_html("https://www.xnxx.com/video-18peqzde/title", XNXX_HTML)
        self.assertEqual(result.title, "Sample XNXX Title")
        self.assertEqual(result.thumbnail, "https://cdn.example/thumb.jpg")
        self.assertEqual(result.duration, 125)
        self.assertEqual(result.stream_url, "https://cdn.example/master.m3u8?e=1")
        self.assertEqual(result.embed_url, "https://www.xnxx.com/embedframe/18peqzde")
        self.assertEqual(result.source, "html")

    def test_html_extract_xvideos(self):
        result = _extract_from_html("https://www.xvideos.com/video.12345678/foo", XVIDEOS_HTML)
        self.assertEqual(result.title, "XVideos Clip")
        self.assertEqual(result.stream_url, "https://cdn.example/xv-hi.mp4")
        self.assertEqual(result.embed_url, "https://www.xvideos.com/embedframe/12345678")

    def test_extract_falls_back_to_html(self):
        with patch("src.extractors.xvideos_xnxx._extract_with_ytdlp", side_effect=ExtractError("fail", 502)):
            with patch("src.extractors.xvideos_xnxx._fetch_html", return_value=XNXX_HTML):
                result = extract_video("https://www.xnxx.com/video-18peqzde/title")
        self.assertEqual(result.source, "html")
        self.assertTrue(result.stream_url)

    def test_removed_video(self):
        with patch("src.extractors.xvideos_xnxx._extract_with_ytdlp", side_effect=ExtractError("fail", 502)):
            with patch("src.extractors.xvideos_xnxx._fetch_html", side_effect=ExtractError("Video has been removed or is unavailable", 404)):
                with self.assertRaises(ExtractError) as ctx:
                    extract_video("https://www.xnxx.com/video-gone123/title")
        self.assertEqual(ctx.exception.status_code, 404)


if __name__ == "__main__":
    unittest.main()
