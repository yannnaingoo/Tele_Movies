# Environment variables

Never commit real `.env` / `.env.local` files.

## Next.js (`nextjs-frontend/.env.local` / Cloudflare secrets)

| Variable | Required | Purpose |
|----------|----------|---------|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-side admin/cron/scrape writes |
| `NEXT_PUBLIC_SITE_URL` | Yes | Canonical site URL |
| `ADMIN_SESSION_SECRET` | Yes | Admin session cookies |
| `SMTP_*` | Password reset | May be limited on Cloudflare Workers |
| `TELEGRAM_BOT_TOKEN` | For posting | Bot API token |
| `TELEGRAM_CHANNEL_ID` | Fallback | If channels table empty |
| `TELEGRAM_DAILY_POST_COUNT` | Fallback | If DB settings unavailable |
| `TELEGRAM_SITE_URL` | Prod Telegram | Public HTTPS for Watch buttons |
| `GROQ_API_KEY` | Optional | Caption localization |
| `TELEGRAM_CAPTION_GROQ_MODEL` | Optional | Default `llama-3.3-70b-versatile` |
| `CRON_SECRET` | Yes in prod | Protects `/api/cron/*` + Worker scheduled handler |
| `DEMO_MODE` | No | Demo soft mode |

### Removed / ignored (no VPS)

| Variable | Status |
|----------|--------|
| `SCRAPER_TRIGGER_URL` | Ignored — scrape is in-process |
| `SCRAPER_TRIGGER_TOKEN` | Ignored |

## Python worker (`python-scraper/.env`)

Only needed if you run the **legacy** local Python package. Not used in production serverless mode.

## Cron authentication

```http
Authorization: Bearer <CRON_SECRET>
```
