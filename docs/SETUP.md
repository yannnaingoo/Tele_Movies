# Local setup (serverless-first)

## Prerequisites

- Node.js 20+ and npm
- A **new or existing** Supabase project (Postgres + anon/service keys)
- Optional: `psql` for applying migrations via `scripts/apply_migration.sh`

No Python VPS is required for local or production. Do not depend on any previous Supabase project’s manual SQL.

## 1. Database

Apply every file in `supabase/migrations/` **in numeric order** (`001` → `029`).

```bash
export DATABASE_URL='postgresql://postgres:PASSWORD@db.PROJECT_REF.supabase.co:5432/postgres'
for f in supabase/migrations/*.sql; do
  ./scripts/apply_migration.sh "$(basename "$f")"
done
```

Migration **029** is required on fresh projects so `anon` can read public tables (`permission denied for table` otherwise).

## 2. Next.js

```bash
cd nextjs-frontend
cp .env.example .env.local
# Fill THIS project's Supabase URL/keys + ADMIN_SESSION_SECRET (+ optional ADMIN_BOOTSTRAP_SECRET)
# Set NEXT_PUBLIC_SITE_URL to http://127.0.0.1:3000 for local
# Do NOT set SCRAPER_TRIGGER_* — scrape runs in-process
npm install
npm run dev -- --hostname 127.0.0.1 --port 3000
```

- Public: http://127.0.0.1:3000  
- Admin: http://127.0.0.1:3000/admin/login  

First admin: empty `admin_users` → login page **Create first admin** (requires bootstrap secret = `ADMIN_BOOTSTRAP_SECRET` or `ADMIN_SESSION_SECRET`).

## 3. Smoke tests

| Check | How |
|-------|-----|
| DB | `GET /api/health/db` |
| Discover scrape | Admin → Discover → Run scraper now |
| Telegram | Admin → Telegram → Post now |
| Titles | Admin → Titles → Sync |

## Production

- Coolify (Node): [COOLIFY_DEPLOY.md](./COOLIFY_DEPLOY.md)
- Cloudflare Workers: [CLOUDFLARE_DEPLOY.md](./CLOUDFLARE_DEPLOY.md)
