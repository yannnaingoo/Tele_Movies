# Local setup (serverless-first)

## Prerequisites

- Node.js 20+ and npm
- A Supabase project (Postgres + anon/service keys)
- Optional: `psql` for applying migrations via `scripts/apply_migration.sh`

No Python VPS is required for local or production.

## 1. Database

Apply every file in `supabase/migrations/` **in numeric order** (`001` → `028`).

```bash
export DATABASE_URL='postgresql://postgres:PASSWORD@db.PROJECT.supabase.co:5432/postgres'
for f in supabase/migrations/*.sql; do
  ./scripts/apply_migration.sh "$(basename "$f")"
done
```

## 2. Next.js

```bash
cd nextjs-frontend
cp .env.example .env.local
# Fill Supabase + TELEGRAM_* + CRON_SECRET + ADMIN_SESSION_SECRET
# Do NOT set SCRAPER_TRIGGER_* — scrape runs in-process
npm install
npm run dev -- --hostname 127.0.0.1 --port 3000
```

- Public: http://127.0.0.1:3000  
- Admin: http://127.0.0.1:3000/admin/login  

First admin: empty `admin_users` → login page **Create first admin**.

## 3. Smoke tests

| Check | How |
|-------|-----|
| DB | `GET /api/health/db` |
| Discover scrape | Admin → Discover → Run scraper now |
| Telegram | Admin → Telegram → Post now |
| Titles | Admin → Titles → Sync |

## Production

See [CLOUDFLARE_DEPLOY.md](./CLOUDFLARE_DEPLOY.md).
