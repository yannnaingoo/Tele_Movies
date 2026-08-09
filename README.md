# MMTele Movies

Next.js public watch site + admin console on **Cloudflare Workers** (OpenNext), with Supabase. Discover scraping, Telegram posting, and link health all run **serverless** — no VPS required.

## Repository layout

| Path | Role |
|------|------|
| `nextjs-frontend/` | Next.js 15 app (public site, admin, APIs, serverless scrape, crons) |
| `python-scraper/` | **Legacy** local reference only (not needed for production) |
| `supabase/migrations/` | Ordered SQL migrations (`001` … `028`) |
| `scripts/` | Helper scripts for applying migrations |
| `docs/` | Maintenance documentation |

## Documentation

See **[docs/README.md](docs/README.md)** for the full index.

## Deploy to Cloudflare (GitHub) — serverless

1. Follow **[docs/GIT_PUSH.md](docs/GIT_PUSH.md)** to create the repo and `git push`.
2. Follow **[docs/CLOUDFLARE_DEPLOY.md](docs/CLOUDFLARE_DEPLOY.md)** for Workers Builds, env vars, custom domain, and built-in Cron Triggers.

```bash
cd nextjs-frontend
npm ci
npm run cf:build
```

## Local development

```bash
# Apply SQL in supabase/migrations/ (001 → 028)

cd nextjs-frontend
cp .env.example .env.local   # fill credentials (no SCRAPER_TRIGGER_* needed)
npm install
npm run dev -- --hostname 127.0.0.1 --port 3000
```

- Site: http://127.0.0.1:3000  
- Admin: http://127.0.0.1:3000/admin/login  

Discover → **Run scraper now** runs in-process against Supabase.

## Stack summary

- **Hosting:** Cloudflare Workers + custom domain  
- **DB:** Supabase  
- **Crons:** Cloudflare Cron Triggers (`worker.ts`)  
- **Scrape:** Next.js `lib/scraper/*` (EPorner/RedTube APIs + cheerio HTML sources)  

Keep `SUPABASE_SERVICE_ROLE_KEY` server-only.
