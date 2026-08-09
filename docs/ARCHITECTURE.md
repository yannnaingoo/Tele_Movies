# Architecture

## High-level

```text
┌─────────────────┐     scrape / discover      ┌──────────────────┐
│  python-scraper │ ─────────────────────────► │     Supabase     │
│  (FastAPI :8000)│ ◄──── scraper_sources ──── │  Postgres + RLS  │
└────────┬────────┘                            └────────▲─────────┘
         │ trigger /run                                 │
         │                                              │
┌────────▼────────┐   public + admin APIs               │
│ nextjs-frontend │ ────────────────────────────────────┘
│ (Next.js :3000) │
└────────┬────────┘
         │ cron + Bot API
         ▼
   Telegram channels
```

## Components

### Next.js (`nextjs-frontend/`)

- **Public site**: browse/watch videos, categories, themed UI, ads (including smartlink unlock overlay).
- **Admin console**: `/admin/*` — videos, discover/sources, Telegram, titles, ads, appearance, link health, backup.
- **API routes**: `/api/*` — videos, resolve-stream, admin CRUD, crons, backup, health.
- **Server libs**: `lib/telegram/*`, `lib/videos/*`, `lib/ads/*`, `lib/scrapers/mmallcar.ts`, etc.

### Python worker (`python-scraper/`)

- Loads enabled rows from `scraper_sources`.
- Fetches HTML/API providers (e.g. EPorner, RedTube) and normalizes into `videos` / discovery queues.
- Optional Telegram-on-scrape (usually **off**; Next.js owns scheduled posts).
- Protected `POST /run` for “Run scraper now” from admin.

### Supabase

- Source of truth for videos, categories, ads, Telegram config, UI settings, admin users, logs.
- RLS for public reads; service role / admin policies for writes.

## Primary data flows

### 1) Ingest → publish

1. Admin configures **Sources** (`scraper_sources`).
2. Worker runs (cron or admin trigger) → inserts/updates videos (often `pending` / discovery).
3. Admin reviews **Discover** / **Videos**, publishes.
4. Published + not yet Telegram-posted videos enter the **Telegram queue**.

### 2) Telegram daily posts

1. Admin sets **schedule times** (Asia/Yangon), one video per slot.
2. Vercel (or external) cron hits `/api/cron/telegram-post` every ~15 minutes.
3. If a slot is due, Next posts **1 video** to all active channels (per-channel caption overrides optional).
4. Titles from `telegram_titles` pool (or Groq localization fallback).
5. Heartbeat stored in `telegram_post_settings.cron_health` for Schedule Health UI.

### 3) Watch playback

1. Watch page loads published + `is_active` video.
2. `VideoPlayer` → `/api/resolve-stream` prefers stable official embeds for tube providers when needed.
3. Optional VPN notice + smartlink click interceptor before unlock.

### 4) Link health

1. Daily cron `/api/cron/check-links` probes stream/embed/source URLs.
2. Auto-actions from `link_health_settings`: disable / unpublish / flag_only.
3. Admin **Link Health** can run checks manually and reactivate videos.

## Trust boundaries

| Secret | Where it lives |
|--------|----------------|
| `SUPABASE_SERVICE_ROLE_KEY` | Next server + Python worker only |
| `TELEGRAM_BOT_TOKEN` | Next (posting) + optionally worker |
| `CRON_SECRET` | Next cron routes + Vercel/external cron |
| `SCRAPER_TRIGGER_TOKEN` | Next → worker `/run` |
| `ADMIN_SESSION_SECRET` | Next admin sessions |
| Anon key | Browser + server (RLS-limited) |

## Related docs

- [FRONTEND.md](./FRONTEND.md) — routes and libs  
- [PYTHON_SCRAPER.md](./PYTHON_SCRAPER.md) — worker details  
- [TELEGRAM.md](./TELEGRAM.md) — posting pipeline  
- [DATABASE.md](./DATABASE.md) — schema overview  
