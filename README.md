# MMTele Movies

Next.js public watch site + admin console. Deploy on **Coolify (Node)** or **Cloudflare Workers (OpenNext)** with a **dedicated Supabase project** per environment. Discover scraping, Telegram posting, and link health run in-process — no Python VPS required for production.

## Repository layout

| Path | Role |
|------|------|
| `nextjs-frontend/` | Next.js 15 app (public site, admin, APIs, serverless scrape) |
| `python-scraper/` | **Legacy** local reference only (not needed for production) |
| `supabase/migrations/` | Ordered SQL migrations (`001` … `029`) |
| `scripts/` | Helper scripts for applying migrations |
| `docs/` | Maintenance documentation |

## Fresh clone → working app

1. Create a **new** Supabase project (do not reuse another env’s DB).  
2. Apply **all** migrations `001` → `029` ([docs/DATABASE.md](docs/DATABASE.md)).  
3. Copy `nextjs-frontend/.env.example` → env for local / Coolify / Cloudflare with **this** project’s keys.  
4. Deploy: **[docs/COOLIFY_DEPLOY.md](docs/COOLIFY_DEPLOY.md)** or **[docs/CLOUDFLARE_DEPLOY.md](docs/CLOUDFLARE_DEPLOY.md)**.  
5. Open `/admin/login` → create first admin with bootstrap secret.

There is **no** hidden dependency on any previous Supabase project.

## Documentation

See **[docs/README.md](docs/README.md)** for the full index.

## Local development

```bash
# Apply SQL in supabase/migrations/ (001 → 029)

cd nextjs-frontend
cp .env.example .env.local   # fill THIS project's credentials
npm install
npm run dev -- --hostname 127.0.0.1 --port 3000
```

- Site: http://127.0.0.1:3000  
- Admin: http://127.0.0.1:3000/admin/login  

## Stack summary

- **Hosting:** Coolify (Node) or Cloudflare Workers  
- **DB:** Supabase (schema + privileges fully in repo migrations)  
- **Scrape:** Next.js `lib/scraper/*`  

Keep `SUPABASE_SERVICE_ROLE_KEY` and `ADMIN_*` secrets server-only (never `NEXT_PUBLIC_`).
