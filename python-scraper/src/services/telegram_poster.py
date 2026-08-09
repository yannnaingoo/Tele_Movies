import logging
import httpx

logger = logging.getLogger(__name__)


class TelegramPoster:
    def __init__(self, token: str, channel_id: str, site_url: str):
        self.api = f"https://api.telegram.org/bot{token}"
        self.channel_id = channel_id
        self.site_url = site_url.rstrip("/")

    def post(self, video: dict) -> int:
        caption = f"<b>{video['title']}</b>\n\n{(video.get('description') or '')[:700]}"
        payload = {
            "chat_id": self.channel_id,
            "caption": caption,
            "parse_mode": "HTML",
            "reply_markup": {
                "inline_keyboard": [[{"text": "Watch on website", "url": f"{self.site_url}/watch/{video['id']}"}]]
            },
        }
        if video.get("thumbnail_url"):
            response = httpx.post(
                f"{self.api}/sendPhoto",
                json={**payload, "photo": video["thumbnail_url"]},
                timeout=30,
            )
        else:
            response = httpx.post(
                f"{self.api}/sendMessage",
                json={**payload, "text": caption},
                timeout=30,
            )

        body_preview = (response.text or "")[:300]
        if response.status_code >= 400:
            raise RuntimeError(f"Telegram HTTP {response.status_code}: {body_preview}")

        result = response.json()
        if not result.get("ok"):
            raise RuntimeError(result.get("description", "Telegram rejected message"))
        return result["result"]["message_id"]
