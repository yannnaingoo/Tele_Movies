# Environment variables

Never commit real `.env` / `.env.local` files. Copy from the examples below.

## Next.js (`nextjs-frontend/.env.local`)

| Variable | Required | Purpose |
|----------|----------|---------|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Public anon key (RLS applies) |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-side admin/cron writes (bypass RLS) |
| `NEXT_PUBLIC_SITE_URL` | Yes | Canonical site URL |
| `ADMIN_SESSION_SECRET` | Yes | Signs admin session cookies |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | For password reset | Gmail App Password recommended |
| `DEMO_MODE` | No | `true` softens some behaviors for demos |
| `SCRAPER_TRIGGER_URL` | For Discover run | Worker `POST /run` URL |
| `SCRAPER_TRIGGER_TOKEN` | With trigger URL | Bearer/header token shared with worker |
| `TELEGRAM_BOT_TOKEN` | For posting | Bot API token |
| `TELEGRAM_CHANNEL_ID` | Fallback | Used if `telegram_channels` is empty |
| `TELEGRAM_DAILY_POST_COUNT` | Fallback | Used if DB settings unavailable (Admin overrides) |
| `TELEGRAM_SITE_URL` | Prod Telegram | Public HTTPS base for Watch buttons |
| `GROQ_API_KEY` | Optional | Burmese caption localization fallback |
| `TELEGRAM_CAPTION_GROQ_MODEL` | Optional | Default `llama-3.3-70b-versatile` |
| `CRON_SECRET` | Yes in prod | Protects `/api/cron/*` |

Example: see `nextjs-frontend/.env.example`.

### Cron authentication

Cron routes expect a secret, typically:

```http
Authorization: Bearer <CRON_SECRET>
```

(or the project’s equivalent header check — keep Vercel Cron / external cron in sync with the route implementation).

## Python worker (`python-scraper/.env`)

| Variable | Required | Purpose |
|----------|----------|---------|
| `SUPABASE_URL` | Yes | Same project as Next |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Insert videos / read sources |
| `TELEGRAM_BOT_TOKEN` | Optional | Only if posting from worker |
| `TELEGRAM_CHANNEL_ID` | Optional | Legacy single channel |
| `SITE_URL` | Optional | Links in worker-side posts |
| `SCRAPER_TRIGGER_TOKEN` | Yes | Must match Next `SCRAPER_TRIGGER_TOKEN` |
| `API_FETCH_ENABLED` | No | EPorner/RedTube API fetchers (`true` default in example) |
| `API_FETCH_QUERY` | No | Default search query |
| `API_FETCH_PER_PAGE` | No | Page size for API fetchers |
| `TELEGRAM_POST_ON_SCRAPE` | Prefer `false` | Leave daily posts to Next.js cron |

Example: see `python-scraper/.env.example`.

## Secret rotation checklist

1. Rotate Supabase service role → update Next + worker → restart both.  
2. Rotate `CRON_SECRET` → update Vercel env + any external cron.  
3. Rotate `SCRAPER_TRIGGER_TOKEN` → update Next + worker together.  
4. Rotate Telegram bot token → update Next (and worker if used).  
5. Rotate `ADMIN_SESSION_SECRET` → all admins must log in again.  
