# Crons & operations (serverless)

Production uses **Cloudflare Cron Triggers** (`wrangler.jsonc` + `worker.ts` / `worker.js`). No VPS curl jobs are required.

| Cron (UTC) | Route | Purpose |
|------------|-------|---------|
| `*/15 * * * *` | `/api/cron/telegram-post` | Yangon schedule slots |
| `30 3 * * *` | `/api/cron/check-links` | Broken-link probe + auto-actions |
| `15 */6 * * *` | `/api/cron/scrape` | Unattended Discover ingest (API providers) |

Auth: `Authorization: Bearer $CRON_SECRET` (also accepted as `x-cron-secret`).

## Manual trigger

```bash
curl -fsS -H "Authorization: Bearer $CRON_SECRET" \
  "https://YOUR_DOMAIN/api/cron/telegram-post"
```

Include HTML sources on scrape cron:

```bash
curl -fsS -H "Authorization: Bearer $CRON_SECRET" \
  "https://YOUR_DOMAIN/api/cron/scrape?html=1&category=asian&limit=20"
```

## Admin-triggered scrape

Admin → Discover → Run scraper now → `POST /api/admin/discover/run` → `lib/scraper/runIngest.ts` (in-process).

## Link health

See Admin → Link Health and `lib/videos/linkCheck.ts`.

## Incident playbooks

**Telegram stopped** — CRON_SECRET / Worker triggers / bot token / queue empty / Schedule Health.  
**Discover empty** — provider toggles / sources enabled / API blocks / Supabase service role.  
**Cron silent** — Worker logs; confirm `triggers.crons` deployed; secret set on Worker env.
