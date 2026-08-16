# Documentation index

Maintenance docs for **mmtele_movies**. Read these when onboardeding, deploying, or changing features.

| Doc | Contents |
|-----|----------|
| [ARCHITECTURE.md](./ARCHITECTURE.md) | System diagram, data flow, trust boundaries |
| [SETUP.md](./SETUP.md) | Local install, first admin, smoke tests |
| [ENV.md](./ENV.md) | Environment variables (Next + Python) |
| [DATABASE.md](./DATABASE.md) | Migrations, important tables, RLS notes |
| [FRONTEND.md](./FRONTEND.md) | Next.js app structure, public vs admin, key libs |
| [PYTHON_SCRAPER.md](./PYTHON_SCRAPER.md) | Worker API, sources, extractors |
| [TELEGRAM.md](./TELEGRAM.md) | Schedule, captions, titles, health dashboard |
| [ADMIN.md](./ADMIN.md) | Admin pages map and common workflows |
| [CRONS_AND_OPS.md](./CRONS_AND_OPS.md) | Vercel crons, secrets, link health |
| [BACKUP.md](./BACKUP.md) | JSON backup/export/import |
| [MAINTENANCE.md](./MAINTENANCE.md) | Checklists, troubleshooting, “where to change X” |
| [CLOUDFLARE_DEPLOY.md](./CLOUDFLARE_DEPLOY.md) | Production deploy (Workers + GitHub + custom domain) |
| [COOLIFY_DEPLOY.md](./COOLIFY_DEPLOY.md) | Production deploy on Coolify (Node) + fresh Supabase |
| [GIT_PUSH.md](./GIT_PUSH.md) | First-time `git init` / GitHub push commands |

## Suggested reading order

1. ARCHITECTURE → SETUP → ENV  
2. DATABASE (apply migrations)  
3. Feature area you touch (TELEGRAM / PYTHON_SCRAPER / FRONTEND)  
4. [COOLIFY_DEPLOY.md](./COOLIFY_DEPLOY.md) or [CLOUDFLARE_DEPLOY.md](./CLOUDFLARE_DEPLOY.md) before going live  
5. MAINTENANCE when something breaks in production  

Fresh clone = **new Supabase** + apply migrations `001`→`029` + new env keys. Never rely on the original project’s manual privileges.

## Conventions

- Prefer **Supabase JS** (no Prisma).
- Admin mutations use `createAdminDataClient()` (service role when configured).
- New DB changes: add `supabase/migrations/0XX_name.sql` and document it in DATABASE.md.
- Do not commit `.env` / `.env.local` secrets.
