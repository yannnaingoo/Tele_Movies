# Python scraper (legacy / local only)

> **Production is 100% serverless.** Discover ingest, crons, and titles sync run inside the Next.js Cloudflare Worker. You do **not** need DigitalOcean or this Python process for production.

The `python-scraper/` package remains as a **reference implementation** and optional local debugging tool.

## Prefer Next.js instead

| Old Python | Serverless replacement |
|------------|------------------------|
| `POST /run` | `POST /api/admin/discover/run` → `lib/scraper/runIngest.ts` |
| EPorner / RedTube APIs | `lib/scraper/apiProviders.ts` |
| HTML `DynamicSourceScraper` | `lib/scraper/dynamicSource.ts` |
| Unattended cron curl | Cloudflare Cron → `/api/cron/scrape` |
| Telegram on scrape | Disabled; use Next `/api/cron/telegram-post` |

## Local Python (optional)

Only if you want to compare behavior locally:

```bash
cd python-scraper
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn src.api:app --host 127.0.0.1 --port 8000 --reload
```

The Next.js admin **no longer calls** `SCRAPER_TRIGGER_URL` by default.
