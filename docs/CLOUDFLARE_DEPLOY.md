# Cloudflare Workers (OpenNext) — 100% serverless

Deploy **only** `nextjs-frontend/` to Cloudflare Workers. No DigitalOcean / VPS is required.

| Workload | Where it runs |
|----------|----------------|
| Public site + Admin | Cloudflare Workers (OpenNext) |
| Discover scrape (API + HTML) | In-process Next.js (`lib/scraper/*`) |
| Telegram schedule posts | Cloudflare Cron → `/api/cron/telegram-post` |
| Link health | Cloudflare Cron → `/api/cron/check-links` |
| Unattended scrape | Cloudflare Cron → `/api/cron/scrape` (every 6h) |
| Database | Supabase (serverless Postgres) |
| Python `python-scraper/` | **Legacy / optional local only** — not needed for production |

## Build settings (Workers Builds / GitHub)

| Setting | Value |
|---------|--------|
| Root directory | `nextjs-frontend` |
| Build command | `npm run cf:build` |
| Deploy command | `npx wrangler deploy --keep-vars` |
| Node version | `20` or `22` |

```bash
cd nextjs-frontend
npm ci
npm run cf:build
# npm run cf:deploy   # after wrangler login
```

## Environment variables (critical)

Set secrets from `nextjs-frontend/.env.example`. **Do not** set `SCRAPER_TRIGGER_URL` / `SCRAPER_TRIGGER_TOKEN`.

Cloudflare has **two** places for env vars:

1. **Build variables** — used during `npm run cf:build` (needed for `NEXT_PUBLIC_*`).
2. **Worker Runtime Variables / Secrets** — used when the site runs (needed for `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `ADMIN_SESSION_SECRET`, `TELEGRAM_BOT_TOKEN`, SMTP, etc.).

If you only set Build variables, the homepage shows “Supabase is not configured” and admin login fails (missing service role / false “table not ready”). Set **both**:

| Variable | Build variables | Worker Runtime (Variables & Secrets) |
|----------|-----------------|--------------------------------------|
| `NEXT_PUBLIC_SUPABASE_URL` | Required | Required |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Required | Required |
| `SUPABASE_SERVICE_ROLE_KEY` | Optional | **Required** (Secret) |
| `ADMIN_SESSION_SECRET` | Optional | **Required** (Secret) |
| `CRON_SECRET` | Optional | **Required** (Secret) |
| `TELEGRAM_BOT_TOKEN` | Optional | Required for Telegram |

Use deploy command `npx wrangler deploy --keep-vars` so dashboard secrets are not wiped on each deploy.

Required for production:

- `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY`
- `NEXT_PUBLIC_SITE_URL` / `TELEGRAM_SITE_URL` → `https://your-domain.com`
- `ADMIN_SESSION_SECRET`
- `TELEGRAM_BOT_TOKEN`
- `CRON_SECRET` (also used by Worker scheduled handler)

## Custom domain

1. Deploy Worker `tele-movies` (must match Cloudflare project name + `wrangler.jsonc`).
2. Workers → Custom Domains → add your domain.
3. Update site URL env vars and redeploy.

## Cron Triggers (built-in — no VPS curl)

Configured in `wrangler.jsonc` + `worker.ts`:

| Cron (UTC) | Route |
|------------|--------|
| `*/15 * * * *` | `/api/cron/telegram-post` |
| `30 3 * * *` | `/api/cron/check-links` |
| `15 */6 * * *` | `/api/cron/scrape` (API providers; add `?html=1` for HTML sources) |

The scheduled handler calls the Worker via `WORKER_SELF_REFERENCE` with `Authorization: Bearer $CRON_SECRET`.

## Discover scrape (serverless)

Admin → Discover → **Run scraper now** hits `/api/admin/discover/run`, which:

1. Pulls EPorner + RedTube JSON APIs (toggleable).
2. Processes enabled `scraper_sources` HTML listings (cheerio + micro-batch queue).
3. Inserts `pending` videos for review — no Python process.

## Titles sync

Admin → Titles → Sync uses **HTTP + cheerio** (no Playwright / no Chromium).

## Limitations vs old VPS

| Item | Notes |
|------|--------|
| Worker CPU/time | HTML scrape processes **5 detail pages per source per run** (queue continues next run) |
| Password reset SMTP | May be flaky on Workers; test or use an HTTPS email API later |
| Logo upload | Data-URL fallback (&lt;400KB) or external HTTPS URL |
| `python-scraper/` | Kept in repo as reference only |

## GitHub checklist

1. Push repo ([GIT_PUSH.md](./GIT_PUSH.md)).
2. Import into Cloudflare Workers Builds.
3. Root `nextjs-frontend`, build `npm run cf:build`, deploy `npx wrangler deploy --keep-vars`.
4. Add **Build** + **Runtime** env vars (see table above) → redeploy.
5. Apply Supabase migrations through `029` (esp. `009` / `010` for admin login, `029` for table privileges).
6. Smoke: `https://your-domain/api/health/db`, homepage, `/admin/login`.
