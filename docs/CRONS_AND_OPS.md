# Crons & operations

## Scheduled jobs (Next.js)

Configured in `nextjs-frontend/vercel.json`:

| Schedule (UTC cron) | Path | Purpose |
|---------------------|------|---------|
| `*/15 * * * *` | `/api/cron/telegram-post` | Gate Yangon schedule slots; post 1 video when due |
| `30 3 * * *` | `/api/cron/check-links` | Probe stream/embed/source URLs; apply link-health action |

Both routes must validate `CRON_SECRET` (see route handlers for exact header/query shape).

### External cron fallback

If the host cannot run `*/15` schedules:

```bash
*/15 * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" \
  "https://YOUR_DOMAIN/api/cron/telegram-post"
```

```bash
30 3 * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" \
  "https://YOUR_DOMAIN/api/cron/check-links"
```

## Link health auto-actions

Table: `link_health_settings` (migration `027`).

| `action` | Effect |
|----------|--------|
| `disable` | Soft-hide via `is_active` (default) |
| `unpublish` | Inactive + move toward draft/unpublished |
| `flag_only` | Record failures only; leave visibility |

Also configurable: `enabled`, `fail_threshold`, `batch_limit`.

Code: `lib/videos/linkCheck.ts`, `lib/videos/linkHealthSettings.ts`.  
Admin: `/admin/link-health`.  
API: `/api/admin/link-health`.

## Telegram schedule ops

- Timezone is **Asia/Yangon** (stored on settings; do not assume UTC for “due” logic).  
- Cron every 15 minutes is intentional so slots are not missed.  
- Health UI reads `cron_health` — if “last run” is stale, check Vercel Cron logs / secret / deployment.  

See [TELEGRAM.md](./TELEGRAM.md).

## Scraper ops

- Worker should stay up for admin-triggered runs.  
- Optional VPS cron can `POST /run` with the trigger token for unattended ingestion.  
- Keep `TELEGRAM_POST_ON_SCRAPE=false` to avoid double-posting.

## Monitoring checklist

1. `GET /api/health/db` on the Next deployment.  
2. Admin → Telegram → Schedule Health (cron heartbeat).  
3. Admin → Logs / Telegram logs for post failures.  
4. Worker `/health` on the VPS.  
5. Supabase dashboard: storage, row counts, auth not required for password admins.

## Incident playbooks (short)

**Telegram stopped posting**  
Secret → cron schedule → bot token → channel IDs → queue empty → schedule_state stuck (clear today’s slots carefully) → Schedule Health errors.

**Site empty / 500**  
Service role / anon URL → migrations applied → RLS → `is_active` / trash flags mass-updated by link health.

**Discover does nothing**  
Worker down → trigger URL/token → sources disabled → provider toggles → rate limits / selector drift.

## Deploy notes

- Set all [ENV](./ENV.md) vars in the host (Vercel project settings).  
- Redeploy after `vercel.json` cron changes.  
- Never put `SUPABASE_SERVICE_ROLE_KEY` in `NEXT_PUBLIC_*`.  
