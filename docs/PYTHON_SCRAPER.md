# Python scraper worker

Root: `python-scraper/`.

FastAPI app that scrapes configured sources and API providers into Supabase. The Next.js admin **Discover → Run scraper now** calls `POST /run`.

## Run locally

```bash
cd python-scraper
source .venv/bin/activate
uvicorn src.api:app --host 127.0.0.1 --port 8000 --reload
```

Docs: http://127.0.0.1:8000/docs  

Env: [ENV.md](./ENV.md) / `.env.example`.

## Entry points

| Path | Auth | Role |
|------|------|------|
| `GET /`, `GET /health` | None | Health |
| `GET /api/categories` | None | Category keyword map |
| `GET/POST /api/extract` | None* | On-demand XNXX/XVideos extract |
| `POST /run` | `SCRAPER_TRIGGER_TOKEN` | Queue / run scrape job |

\*Do not expose extract publicly on the open internet without your own auth/rate limits.

`POST /run` body (optional):

- `category`, `keyword`, `page`, `limit`  
- `api_only` — skip HTML sources  
- `active_providers` — e.g. `["xvideos","xnxx"]`

## Source layout

```text
src/
  api.py                 # FastAPI
  main.py                # run_all orchestration
  config.py              # settings from env
  scrapers/              # HTML scrapers (dynamic, mmallcar, yametsanda, …)
  extractors/            # eporner, redtube, xvideos_xnxx, normalize
  fetchers/              # API video fetcher
  services/
    supabase_repository.py
    category_map.py
    content_safety.py
    telegram_poster.py   # usually unused if TELEGRAM_POST_ON_SCRAPE=false
    local_scrape_queue.py
```

## How sources are chosen

1. Enabled rows in Supabase `scraper_sources` (Admin → Sources).  
2. Provider toggles in `scraper_providers` (Admin → Discover controls).  
3. Env `API_FETCH_*` for EPorner/RedTube API batch size/query.

Prefer managing HTML sites in the admin UI rather than hard-coding new sites — extend `scrapers/` + seed a `scraper_sources` row when needed.

## Telegram from the worker

Set `TELEGRAM_POST_ON_SCRAPE=false` in production. Scheduled posts are owned by Next.js (`/api/cron/telegram-post`) so schedule slots, titles pool, and channel captions stay consistent.

## Deploy (VPS sketch)

1. Clone repo; create venv; install `requirements.txt`.  
2. Configure `.env` with production Supabase + matching trigger token.  
3. Run under systemd/Docker:

```bash
uvicorn src.api:app --host 0.0.0.0 --port 8000
```

4. Put TLS reverse proxy in front if exposed.  
5. Point Next `SCRAPER_TRIGGER_URL` at `https://your-vps/run`.  
6. Optionally cron a local `curl` to `/run` for periodic ingestion (in addition to admin triggers).

## Troubleshooting

| Symptom | Check |
|---------|--------|
| Admin Run scraper 401/403 | Token mismatch Next ↔ worker |
| Run 500 / no inserts | Service role, RLS, source selectors, provider flags |
| Empty discoveries | Sources disabled; API_FETCH_ENABLED false; bad selectors |
| CORS from browser | Prefer Next server-side trigger (admin API), not browser→worker |

Also see [MAINTENANCE.md](./MAINTENANCE.md).  
