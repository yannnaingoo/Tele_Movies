# MMTele Movies

Next.js public watch site + admin console, Python ingestion worker, and Supabase database for discovering, publishing, and broadcasting adult video listings (with Telegram auto-posts).

## Repository layout

| Path | Role |
|------|------|
| `nextjs-frontend/` | Next.js 15 app (public site, admin, APIs, crons) |
| `python-scraper/` | FastAPI worker for HTML/API scraping into Supabase |
| `supabase/migrations/` | Ordered SQL migrations (`001` … `027+`) |
| `scripts/` | Helper scripts for applying migrations |
| `docs/` | **Maintenance documentation** (start here) |

## Deploy to Cloudflare (GitHub)

1. Follow **[docs/GIT_PUSH.md](docs/GIT_PUSH.md)** to create the repo and `git push`.
2. Follow **[docs/CLOUDFLARE_DEPLOY.md](docs/CLOUDFLARE_DEPLOY.md)** for Workers Builds, env vars, custom domain, and crons.

Local Cloudflare bundle check:

```bash
cd nextjs-frontend
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm run cf:build
```

## Documentation

See **[docs/README.md](docs/README.md)** for the full index:

- [Architecture](docs/ARCHITECTURE.md)
- [Local setup](docs/SETUP.md)
- [Environment variables](docs/ENV.md)
- [Database & migrations](docs/DATABASE.md)
- [Frontend / Next.js](docs/FRONTEND.md)
- [Python scraper](docs/PYTHON_SCRAPER.md)
- [Telegram posting](docs/TELEGRAM.md)
- [Admin console](docs/ADMIN.md)
- [Crons & operations](docs/CRONS_AND_OPS.md)
- [Backup / export](docs/BACKUP.md)
- [Maintenance checklist](docs/MAINTENANCE.md)

## Quick start

```bash
# 1) Apply all SQL files in supabase/migrations/ (Supabase SQL editor, in order)

# 2) Next.js
cd nextjs-frontend
cp .env.example .env.local   # fill credentials
npm install
npx playwright install chromium   # for mmallcar title sync
npm run dev -- --hostname 127.0.0.1 --port 3000

# 3) Python worker
cd ../python-scraper
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env           # fill credentials
uvicorn src.api:app --host 127.0.0.1 --port 8000 --reload
```

- Site: http://127.0.0.1:3000  
- Admin: http://127.0.0.1:3000/admin/login  
- Scraper API: http://127.0.0.1:8000/docs  

## Deployment (short)

**Recommended:** Cloudflare Workers via OpenNext — see **[docs/CLOUDFLARE_DEPLOY.md](docs/CLOUDFLARE_DEPLOY.md)**.

- Deploy `nextjs-frontend` to Cloudflare Workers (GitHub → Workers Builds). Root dir: `nextjs-frontend`.
- Build: `npm run cf:build` · Deploy: `npx wrangler deploy`.
- Run `python-scraper` on a VPS. Protect `/run` with `SCRAPER_TRIGGER_TOKEN`.
- Schedule HTTP crons against `/api/cron/telegram-post` and `/api/cron/check-links` (Vercel cron is not used on Cloudflare).
- Keep `SUPABASE_SERVICE_ROLE_KEY` server-only (Next + Python), never in the browser.

## License / content

Operate only on hosts and in jurisdictions that allow your content and ad stack. This repo assumes adult content workflows (age/VPN gates, smartlink unlock, etc.).
