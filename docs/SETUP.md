# Local setup

## Prerequisites

- Node.js 20+ and npm
- Python 3.11+ (recommended)
- A Supabase project (Postgres + anon/service keys)
- Optional: `psql` for applying migrations via `scripts/apply_migration.sh`
- Playwright Chromium (for Admin → Titles → Sync from mmallcar)

## 1. Database

Apply every file in `supabase/migrations/` **in numeric order** (`001` → `028`).

**Option A — Supabase SQL Editor**  
Paste each file and run.

**Option B — CLI**

```bash
export DATABASE_URL='postgresql://postgres:PASSWORD@db.PROJECT.supabase.co:5432/postgres'
./scripts/apply_migration.sh 001_initial_schema.sql
# …repeat for each migration, or loop:
for f in supabase/migrations/*.sql; do
  ./scripts/apply_migration.sh "$(basename "$f")"
done
```

See [DATABASE.md](./DATABASE.md) for what each migration does.

## 2. Next.js frontend

```bash
cd nextjs-frontend
cp .env.example .env.local
# Edit .env.local — see ENV.md
npm install
npx playwright install chromium
npm run dev -- --hostname 127.0.0.1 --port 3000
```

Open:

- Public: http://127.0.0.1:3000  
- Admin login: http://127.0.0.1:3000/admin/login  

### First admin user

After migrations `009` / `010`, open `/admin/login`. If `admin_users` is empty, the page shows **Create first admin** (bootstrap) and `POST /api/admin/admins` creates a `superadmin` without a prior session.

Password reset emails need SMTP vars (`SMTP_*`) in `.env.local`.

## 3. Python scraper

```bash
cd python-scraper
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env — same Supabase project; SCRAPER_TRIGGER_TOKEN must match Next.js
uvicorn src.api:app --host 127.0.0.1 --port 8000 --reload
```

- Health: http://127.0.0.1:8000/health  
- OpenAPI: http://127.0.0.1:8000/docs  

In Next `.env.local`:

```env
SCRAPER_TRIGGER_URL=http://127.0.0.1:8000/run
SCRAPER_TRIGGER_TOKEN=<same as python .env>
```

## 4. Smoke tests

| Check | How |
|-------|-----|
| DB reachable | `GET /api/health/db` on Next |
| Public catalog | Home loads published videos |
| Admin login | `/admin/login` → dashboard |
| Discover run | Admin → Discover → Run scraper (worker must be up) |
| Telegram schedule | Admin → Telegram → set times; use **Post now** on a slot |
| Cron auth | `curl -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3000/api/cron/telegram-post` |

## Common local pitfalls

- Using `localhost` vs `127.0.0.1` inconsistently with CORS on the worker (worker allows both `3000` origins).
- Telegram Watch buttons need a public HTTPS `TELEGRAM_SITE_URL` in production (not localhost).
- Playwright not installed → Titles sync fails.
- Service role missing → admin mutations fail silently or with 500s.
- Migrations skipped → missing columns (`schedule_times`, `cron_health`, `caption_override`, etc.).

## Production deploy (minimal)

1. Apply migrations to prod Supabase.  
2. Deploy Next (`nextjs-frontend`) with env from [ENV.md](./ENV.md).  
3. Run worker on a VPS with process manager; set `SCRAPER_TRIGGER_URL` to that host.  
4. Ensure Vercel Cron (or external cron) can hit cron routes with `CRON_SECRET`.  
5. Confirm bot is admin in all Telegram channels listed in Admin → Telegram.  
