# Cloudflare Workers (OpenNext) deployment

This project deploys the **Next.js app** (`nextjs-frontend/`) to **Cloudflare Workers** via `@opennextjs/cloudflare` (GitHub → Workers Builds). The **Python scraper** stays on a VPS.

> Prefer **Workers** (not classic Pages Functions / `@cloudflare/next-on-pages`). OpenNext is the supported path for Next.js 15 App Router.

## Prerequisites

1. Cloudflare account (Workers Paid recommended if the Worker gzip size exceeds Free limits).
2. GitHub repo containing this project.
3. Supabase migrations applied through `028_performance_indexes.sql`.
4. Python scraper reachable at a public `SCRAPER_TRIGGER_URL` (VPS).

## Build settings (Workers Builds / GitHub)

| Setting | Value |
|---------|--------|
| Root directory | `nextjs-frontend` |
| Build command | `npm run cf:build` |
| Deploy command | `npx wrangler deploy` |
| Node version | `20` or `22` |
| Build env | `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1` |

Local equivalent:

```bash
cd nextjs-frontend
npm ci
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm run cf:build
# then: npm run cf:deploy   (requires wrangler login)
```

## Environment variables (Cloudflare → Worker → Settings → Variables)

Set the same secrets as `nextjs-frontend/.env.example` (as **Secrets** where sensitive):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `NEXT_PUBLIC_SITE_URL` → `https://your-custom-domain.com`
- `TELEGRAM_SITE_URL` → same public HTTPS URL
- `ADMIN_SESSION_SECRET`
- `TELEGRAM_BOT_TOKEN`
- `CRON_SECRET`
- `SCRAPER_TRIGGER_URL` / `SCRAPER_TRIGGER_TOKEN`
- `SMTP_*` (password reset; may be limited on Workers — test after deploy)
- `GROQ_API_KEY` (optional)
- `TELEGRAM_CHANNEL_ID` / `TELEGRAM_DAILY_POST_COUNT` (fallbacks)

Also set for builds:

- `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`

## Custom domain

1. Deploy once → note the `*.workers.dev` URL.
2. Cloudflare Dashboard → Workers → **mmtele-movies** → **Custom Domains** → add your domain.
3. Or attach a route under your zone (DNS already on Cloudflare).
4. Update `NEXT_PUBLIC_SITE_URL` + `TELEGRAM_SITE_URL` to the custom domain and redeploy.

## Cron jobs (Vercel.json does not apply)

Call the HTTP cron routes with your secret (external cron or another Worker):

```bash
# Every 15 minutes — Telegram schedule gate
*/15 * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" \
  "https://your-domain.com/api/cron/telegram-post"

# Daily 03:30 UTC — link health
30 3 * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" \
  "https://your-domain.com/api/cron/check-links"
```

You can run these curls from the same VPS that hosts `python-scraper`.

## Cloudflare limitations (important)

| Feature | On Workers |
|---------|------------|
| Public site / admin / APIs | Supported |
| Telegram daily post + schedule | Supported (via HTTP cron) |
| Logo upload | Falls back to **data URL** (keep logos &lt; 400KB) or use an HTTPS URL |
| Titles sync (Playwright) | **Not supported** — run locally/VPS against prod Admin API or seed titles manually |
| Local file trash cleanup | No-op (remote URLs only) |

## GitHub connect checklist

1. Push this repo (commands: [GIT_PUSH.md](./GIT_PUSH.md)).
2. Cloudflare Dashboard → **Workers & Pages** → **Create** → **Import repository**.
3. Select the repo; set root to `nextjs-frontend`.
4. Build command `npm run cf:build`, deploy `npx wrangler deploy`.
5. Add env vars/secrets → deploy.
6. Attach custom domain.
7. Point scraper + cron at the production URL.

## Useful files

- `wrangler.jsonc` — Worker name `mmtele-movies`, `nodejs_compat`
- `open-next.config.ts` — OpenNext Cloudflare config
- `public/_headers` — long-cache for `/_next/static/*`
- `vercel.json` — ignored on Cloudflare (kept for reference only)
