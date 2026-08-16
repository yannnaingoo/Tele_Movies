# Environment variables

Never commit real `.env` / `.env.local` files. Use `nextjs-frontend/.env.example` as the template.

Each **new** Coolify/Supabase deployment must use **that** project’s URL and keys — never hardcode another project’s credentials in the repo.

## Public (browser / build — `NEXT_PUBLIC_*`)

| Variable | Required | Purpose |
|----------|----------|---------|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase API URL for this project |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Anon/publishable key (RLS applies) |
| `NEXT_PUBLIC_SITE_URL` | Yes | Canonical public origin (`https://your-domain` or `http://…sslip.io` for HTTP previews) |
| `ADMIN_COOKIE_SECURE` | Optional | Override Secure cookie flag (`true`/`false`). Auto: follows `NEXT_PUBLIC_SITE_URL` scheme |

## Server-only secrets (never `NEXT_PUBLIC_`)

| Variable | Required | Purpose |
|----------|----------|---------|
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Admin APIs, scrape, Telegram, bypasses RLS |
| `ADMIN_SESSION_SECRET` | Yes | HMAC for `admin_session` cookie; default first-admin bootstrap gate |
| `ADMIN_BOOTSTRAP_SECRET` | Optional | If set, first-admin form must use this value instead of `ADMIN_SESSION_SECRET` |
| `CRON_SECRET` | Yes in prod | Protects `/api/cron/*` |
| `TELEGRAM_BOT_TOKEN` | For posting | Bot API token |
| `TELEGRAM_CHANNEL_ID` | Fallback | If channels table empty |
| `TELEGRAM_DAILY_POST_COUNT` | Fallback | If DB settings unavailable |
| `TELEGRAM_SITE_URL` | Prod Telegram | Public HTTPS for Watch buttons (usually same host as site) |
| `GROQ_API_KEY` | Optional | Caption localization |
| `TELEGRAM_CAPTION_GROQ_MODEL` | Optional | Default `llama-3.3-70b-versatile` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | Password reset | Email delivery |
| `DEMO_MODE` | No | Demo soft mode |

### Removed / ignored (no VPS)

| Variable | Status |
|----------|--------|
| `SCRAPER_TRIGGER_URL` | Ignored — scrape is in-process |
| `SCRAPER_TRIGGER_TOKEN` | Ignored |

## Python worker (`python-scraper/.env`)

Only needed if you run the **legacy** local Python package. Not used in Coolify/Cloudflare production.

## Cron authentication

```http
Authorization: Bearer <CRON_SECRET>
```
