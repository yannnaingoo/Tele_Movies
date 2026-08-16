# Coolify deployment (repeatable / fresh clone)

Deploy **`nextjs-frontend/`** as a Node.js app on Coolify. Use a **new** Supabase project per deployment. Do not reuse the original project’s hidden SQL or privileges—everything required is in `supabase/migrations/` (`001` → `029`).

## Prerequisites

1. GitHub clone of this repository
2. Brand-new Supabase project
3. Coolify application (any domain)

## 1. Database (new Supabase)

In the Supabase SQL Editor (or `psql` / `scripts/apply_migration.sh`), apply **every** file in order:

```text
supabase/migrations/001_….sql
…
supabase/migrations/028_….sql
supabase/migrations/029_public_table_privileges.sql   ← required for anon SELECT
```

```bash
export DATABASE_URL='postgresql://postgres:PASSWORD@db.PROJECT_REF.supabase.co:5432/postgres'
for f in supabase/migrations/*.sql; do
  ./scripts/apply_migration.sh "$(basename "$f")"
done
```

`029` grants least-privilege table access so public pages work on a fresh project without relying on the old database’s ACLs.

## 2. Coolify application settings

| Setting | Value |
|---------|--------|
| **Base Directory** | `nextjs-frontend` |
| **Build Pack** | Nixpacks (or Dockerfile in `nextjs-frontend/`) |
| **Install** | `npm ci` (Nixpacks default) |
| **Build** | `npm run build` |
| **Start** | `npm run start` |
| **Port** | `3000` |
| **Domain** | Your domain (any) — do not hardcode in the repo |

Root `package.json` exists so Nixpacks can detect Node even if Base Directory is unset; **always set Base Directory = `nextjs-frontend`** to avoid duplicate lockfile warnings.

### Build env (important)

| Variable | Build time | Runtime |
|----------|------------|---------|
| `NODE_ENV` | **Off** (runtime only) — or use `development` at build | `production` |
| `NEXT_PUBLIC_SUPABASE_URL` | **On** | **On** |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **On** | **On** |
| `SUPABASE_SERVICE_ROLE_KEY` | Off (runtime only) | **On** |
| `ADMIN_SESSION_SECRET` | Off (runtime only) | **On** |

Coolify warns when `NODE_ENV=production` is available at build time — it skips devDependencies (`typescript`, etc.) and can break `next build`.

If the build dies at **“Collecting page data”** with exit code **255**, increase the server/build container memory (≥ **2 GB** RAM recommended for Next.js 15).

## 3. Environment variables (Coolify)

### Public (build + runtime)

| Variable | Required |
|----------|----------|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes |
| `NEXT_PUBLIC_SITE_URL` | Yes — `https://your-coolify-domain` (use `http://…` for sslip.io HTTP previews) |
| `ADMIN_COOKIE_SECURE` | Optional — `false` forces non-Secure cookies on HTTP; `true` forces Secure |

### Server-only secrets (runtime only — never `NEXT_PUBLIC_`)

| Variable | Required |
|----------|----------|
| `SUPABASE_SERVICE_ROLE_KEY` | Yes — admin + scrapers + writes |
| `ADMIN_SESSION_SECRET` | Yes — session HMAC + default bootstrap gate |
| `ADMIN_BOOTSTRAP_SECRET` | Optional — if set, first-admin form must use this instead of session secret |
| `CRON_SECRET` | Yes if you call cron routes |
| `TELEGRAM_BOT_TOKEN` | If using Telegram |
| `TELEGRAM_SITE_URL` | Same public HTTPS origin as the site |
| `SMTP_*` | If using password reset email |
| `GROQ_API_KEY` | Optional captions |

Copy from `nextjs-frontend/.env.example`. Use **this deployment’s** Supabase keys only.

## 4. First admin (bootstrap)

1. Open `https://YOUR_DOMAIN/admin/login`
2. When `admin_users` is empty, the UI shows **Create first admin**
3. Enter username, email, password, and **Bootstrap secret** (= `ADMIN_BOOTSTRAP_SECRET` or `ADMIN_SESSION_SECRET`)
4. Submit → creates `superadmin` → signs in

Rules:

| Admins in DB | Who can create admins |
|--------------|------------------------|
| 0 | Anyone with the bootstrap secret (one-time window) |
| ≥ 1 | Signed-in admin session only |

## 5. Smoke checks

| Check | Expect |
|-------|--------|
| `GET /api/health/db` | `"ok": true`, `hasServiceRole: true` |
| Home / navbar | No `permission denied for table …` |
| `/admin/login` | Bootstrap or sign-in works |
| Admin → Videos | Lists (may be empty) |

## 6. Cloning again (checklist)

1. New domain + new Coolify app  
2. New Supabase project  
3. Apply migrations `001`→`029`  
4. New env keys (never copy production secrets from another clone blindly—generate new `ADMIN_*` / `CRON_*`)  
5. Deploy → bootstrap first admin  

No dependency on any previous Supabase project.
