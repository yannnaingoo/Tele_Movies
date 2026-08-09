# Maintenance guide

Practical “where do I change X?” and checklists for future updates.

## Where to change X

| Goal | Start here |
|------|------------|
| Public watch layout / related videos | `app/(public)/watch/[id]/page.tsx`, `lib/videos/queries.ts` |
| Stream resolution | `app/api/resolve-stream/route.ts`, player components |
| Smartlink unlock clicks | Ads admin + migration `022`, ad components |
| Theme / layout | Admin Appearance → `ui_settings` / `lib` UI settings routes |
| Scraper site selectors | Admin Sources → `scraper_sources`; Python `src/scrapers/` |
| API tube providers | `python-scraper/src/extractors/`, `fetchers/api_video_fetcher.py` |
| Discover run trigger | `app/api/admin/discover/run/route.ts` → worker `/run` |
| Telegram schedule logic | `lib/telegram/postSettings.ts`, `dailyPost.ts`, cron route |
| Per-channel captions | `telegram_channels` + admin Telegram caption UI |
| Title pool / mmallcar sync | `lib/scrapers/mmallcar.ts`, `/api/admin/titles/sync` |
| Link health policy | `link_health_settings`, `lib/videos/linkCheck.ts` |
| Admin nav item | `components/admin/nav.ts` |
| Admin mobile CSS | `app/globals.css`, `AdminChrome.tsx` |
| Cron schedule | `vercel.json` + host cron |
| Config backup sections | `lib/admin/backup.ts` |
| New DB column/table | `supabase/migrations/0XX_*.sql` then app libs |
| Public/query performance | `028_performance_indexes.sql`, `lib/videos/queries.ts` |
| Admin list pagination | `/api/admin/videos`, `/api/admin/discover`, `/api/admin/videos/trash` |

## Release checklist

1. Migrations applied on target Supabase (all pending files, **including `028_performance_indexes.sql`**).  
2. Env vars present on Next + worker ([ENV.md](./ENV.md)).  
3. `npm run build` succeeds for `nextjs-frontend`.  
4. Worker `/health` OK; Discover run smoke test.  
5. Telegram **Post now** smoke test; Schedule Health updates after cron.  
6. Link Health mode reviewed (`flag_only` if you want zero auto-hides).  
7. Backup JSON exported before risky Telegram/UI changes.  
8. Playwright Chromium available wherever Titles sync runs (usually the Next host).  
9. Smoke: public home + category page + watch related + Admin Videos search/paging.

## Troubleshooting matrix

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| Cron never fires | Host plan / `vercel.json` / secret | External cron; verify auth header |
| Posts at wrong time | Assuming UTC | Logic uses Asia/Yangon |
| Duplicate posts | Worker `TELEGRAM_POST_ON_SCRAPE=true` + Next cron | Disable worker posting |
| Empty captions / English only | Empty `telegram_titles`; Groq missing | Sync titles; set `GROQ_API_KEY` |
| Videos vanish from site | Link health `disable`/`unpublish` | Reactivate; raise threshold; `flag_only` |
| Admin 500 on save | Missing migration column | Apply latest SQL |
| Titles sync fails | No Playwright browser | `npx playwright install chromium` |
| Tailwind build error on admin CSS | `@apply` with utility-named selectors | Avoid those patterns in `globals.css` |

## Adding a feature (recommended flow)

1. Design DB change → migration with comments.  
2. Server lib + API route (service role for admin).  
3. Admin UI page or card; add nav if top-level.  
4. Document in the matching `docs/*.md` file.  
5. If config: backup section.  
6. If scheduled: cron route + ops note.

## Docs ownership

| When you change… | Update… |
|------------------|---------|
| Architecture / new service | `ARCHITECTURE.md` |
| Setup steps | `SETUP.md` |
| Env vars | `ENV.md` + `.env.example` |
| Schema | `DATABASE.md` |
| Next routes/libs | `FRONTEND.md` |
| Worker | `PYTHON_SCRAPER.md` |
| Telegram behavior | `TELEGRAM.md` |
| Admin pages | `ADMIN.md` |
| Crons / prod ops | `CRONS_AND_OPS.md` |
| Backup shape | `BACKUP.md` |

Keep the root [README.md](../README.md) short; link into `docs/` rather than duplicating long guides.  
