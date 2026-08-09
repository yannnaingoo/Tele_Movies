# Frontend (Next.js)

App root: `nextjs-frontend/`.

- Next.js 15, React 19, Tailwind  
- Supabase JS (SSR + service role on server)  
- Playwright (title sync), Groq (caption fallback), nodemailer (admin reset)

## Directory map

| Path | Purpose |
|------|---------|
| `app/(public)/` | Public pages (home, watch, categories, themes) |
| `app/admin/` | Admin pages (client/server UI) |
| `app/api/` | Route handlers (public + admin + cron) |
| `components/` | Shared UI (player, ads, admin chrome) |
| `lib/supabase/` | Browser / server / admin clients |
| `lib/telegram/` | Daily post, settings, captions, health |
| `lib/videos/` | Queries, link check |
| `lib/ads/` | Ad helpers / smartlink |
| `lib/scraper/` | Serverless Discover ingest (API + HTML) |
| `lib/scrapers/` | Title sync helpers (mmallcar HTTP/cheerio) |
| `lib/admin/` | Backup, session helpers |
| `app/globals.css` | Global + **admin mobile** styles |

## Public site

- Browse published videos; filter by category.  
- Watch: `app/(public)/watch/[id]/page.tsx`  
  - Related (“More like this”) via `listRelatedVideos` in `lib/videos/queries.ts`  
  - Player resolves streams through `/api/resolve-stream` (and proxy when needed).  
- Ads: placements from `ad_slots` (above/below player, sidebar, social bar, popunder, smartlink unlock).  
- Appearance driven by `ui_settings` + `site_identity`.

## Admin

See [ADMIN.md](./ADMIN.md). Shell: `components/admin/AdminChrome.tsx` + `components/admin/nav.ts`.

Auth: cookie session (`ADMIN_SESSION_SECRET`), routes under `/api/admin/auth/*`.

## Key libraries (server)

| Module | Responsibility |
|--------|----------------|
| `lib/telegram/dailyPost.ts` | Pick next video, post to all channels |
| `lib/telegram/postSettings.ts` | Schedule times, schedule_state, daily limit |
| `lib/telegram/scheduleHealth.ts` | Cron heartbeat → `cron_health` |
| `lib/videos/linkCheck.ts` | Probe URLs; apply auto-actions |
| `lib/videos/linkHealthSettings.ts` | Read/write `link_health_settings` |
| `lib/admin/backup.ts` | Export/import JSON packs |
| `lib/scrapers/mmallcar.ts` | Playwright sync into `telegram_titles` |

## Notable API routes

| Route | Notes |
|-------|-------|
| `GET /api/videos`, `GET /api/categories` | Public catalog |
| `GET/POST /api/resolve-stream` | Playback URL resolution |
| `POST /api/proxy-stream`, `proxy-image` | Proxied media |
| `/api/admin/*` | Session-protected admin CRUD |
| `POST /api/admin/titles/sync` | mmallcar → `telegram_titles` |
| `GET/POST /api/admin/telegram/settings` | Schedule + post settings |
| `GET /api/admin/telegram/schedule-health` | Health dashboard data |
| `GET/POST /api/admin/link-health` | Settings + manual check |
| `GET/POST /api/admin/backup` | Backup export/import |
| `POST /api/admin/discover/run` | Serverless scrape (no VPS) |
| `GET /api/cron/telegram-post` | Cloudflare Cron ~15m |
| `GET /api/cron/check-links` | Daily link probe |
| `GET /api/cron/scrape` | Unattended serverless ingest |
| `GET /api/health/db` | DB connectivity |

## Crons

Defined in `vercel.json`:

- `*/15 * * * *` → `/api/cron/telegram-post`  
- `30 3 * * *` → `/api/cron/check-links`  

Details: [CRONS_AND_OPS.md](./CRONS_AND_OPS.md), [TELEGRAM.md](./TELEGRAM.md).

## Dev commands

```bash
cd nextjs-frontend
npm run dev
npm run build
npm run lint
```

Bind to `127.0.0.1` if you hit IPv6/localhost issues with the Python worker CORS list.

## Styling notes

- Public themes are data-driven (`ui_settings`).  
- Admin mobile layout lives largely in `globals.css` + `AdminChrome` (drawer, safe areas).  
- Avoid Tailwind `@apply` on selectors that include utility class names like `.items-center` (circular dependency risk).  
