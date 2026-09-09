# Database & migrations

All schema lives in `supabase/migrations/`. Apply **in filename order**. Helper:

```bash
export DATABASE_URL='postgresql://…'
./scripts/apply_migration.sh 024_telegram_post_schedule.sql
```

There is no Prisma schema — the app uses `@supabase/supabase-js` and SQL migrations as the source of truth.

## Migration catalog

| File | Summary |
|------|---------|
| `001_initial_schema.sql` | `videos`, `ad_slots`, legacy `admin_users`, `scrape_runs`, RLS, `bump_video_views` |
| `002_admin_video_management.sql` | Admin video management fields / policies |
| `003_discovery_queue.sql` | Discovery / draft status for scrape review |
| `004_scraper_sources.sql` | `scraper_sources` (HTML selectors, enable flags) |
| `005_scrape_queue.sql` | `scrape_queue` micro-batch URL queue + source seeds |
| `006_video_trash.sql` | Soft-delete / trash columns; public hides trashed |
| `007_video_categories.sql` | `categories`, `video_categories` |
| `008_nav_links.sql` | Editable public navbar links |
| `009_admin_password_users.sql` | Password-based `admin_users` (replaces Auth-only membership) |
| `010_admin_email_reset.sql` | Email + reset token fields on admins |
| `011_admin_logs.sql` | Admin audit log |
| `012_telegram_channels.sql` | Multi-channel Telegram targets |
| `013_telegram_post_buttons.sql` | Inline buttons + `telegram_post_settings` singleton |
| `014_scrape_categories.sql` | Extra scrape category seeds |
| `015_scraper_providers.sql` | Toggleable providers (API + HTML) |
| `016_telegram_queue.sql` | Manual queue order / exclude-from-auto-post |
| `017_ui_settings.sql` | Theme / color singleton |
| `018_ui_layout_styles.sql` | Layout & nav style columns |
| `019_telegram_logs_and_link_health.sql` | `telegram_logs`, video link-health flags (`is_active`, etc.) |
| `020_site_identity.sql` | Brand / logo singleton |
| `021_ui_themes_4_5.sql` | Themes 4–5 + drawer nav defaults |
| `022_ad_smartlink_click_threshold.sql` | Smartlink unlock click threshold on ads |
| `023_telegram_titles.sql` | Burmese title pool for captions |
| `024_telegram_post_schedule.sql` | `daily_limit`, `schedule_times`, `timezone`, `schedule_state` |
| `025_telegram_channel_captions.sql` | Per-channel `caption_override` / `caption_style` |
| `026_telegram_cron_health.sql` | `cron_health` jsonb on post settings |
| `027_link_health_settings.sql` | Singleton auto-action config for broken links |
| `028_performance_indexes.sql` | Scale indexes (feed, trending, title trigram, Telegram queue, link-check), `list_categories_with_counts` + `list_related_videos` RPCs |
| `029_public_table_privileges.sql` | **Required on fresh Supabase:** explicit `GRANT`s for `anon`/`authenticated`/`service_role` (fixes `permission denied for table …`) |
| `030_ad_slots_domain.sql` | `ad_slots.domain` for multi-host Adsterra configs (`default` fallback + hostname index) |

When you add `031_*.sql`, document it here and bump any backup section list if new config tables are introduced.

## Important tables (quick map)

| Table | Role |
|-------|------|
| `videos` | Catalog; statuses, trash, telegram queue fields, link health |
| `categories` / `video_categories` | Public filters + related videos |
| `scraper_sources` / `scraper_providers` / `scrape_queue` | Ingestion config |
| `ad_slots` | Adsterra placements (smartlink, popunder, social bar, banners) keyed by `domain` |
| `admin_users` / `admin_logs` | Password admin + audit |
| `nav_links` | Public header |
| `ui_settings` / `site_identity` | Appearance + brand |
| `telegram_channels` | Destinations + caption overrides |
| `telegram_post_settings` | Schedule, buttons toggle, cron health |
| `telegram_post_buttons` | Inline keyboard templates |
| `telegram_titles` | Caption title pool |
| `telegram_logs` | Post analytics |
| `link_health_settings` | Broken-link cron behavior |

## Singleton pattern

These tables use `id = 1` (or equivalent) as a singleton:

- `telegram_post_settings`
- `ui_settings`
- `site_identity`
- `link_health_settings`

Admin APIs upsert that single row rather than creating many.

## RLS notes

- Public/anon: published, non-trashed, active videos; enabled ads; public nav/UI reads as policies allow.
- Password admin APIs use **service role** via `createAdminDataClient()` and bypass RLS.
- Do not expose the service role to the browser.
- **Privileges:** RLS alone is not enough. Fresh projects must apply `029_public_table_privileges.sql` so `anon` can `SELECT` public tables and `service_role` can manage all app tables. Without `029`, PostgREST returns `permission denied for table …`.

## Fresh project checklist

1. Apply `001` → `029` in order (never skip `029` on a new project).
2. Configure env from `nextjs-frontend/.env.example` with **this** project’s keys.
3. Deploy (Coolify: [COOLIFY_DEPLOY.md](./COOLIFY_DEPLOY.md) or Cloudflare: [CLOUDFLARE_DEPLOY.md](./CLOUDFLARE_DEPLOY.md)).
4. Bootstrap first admin with bootstrap secret.

## Status / lifecycle (videos)

Exact enum values evolved across migrations (`published`, drafts/discovery, trash). Operationally:

1. Scraper inserts discoveries (pending/draft).  
2. Admin publishes → visible on site.  
3. Eligible published videos enter Telegram queue until posted.  
4. Trash soft-hides; Link Health can set `is_active = false` or unpublish.  

Always check current columns in the latest migrations before writing new queries.

## Performance (migration `028`)

Apply **`028_performance_indexes.sql` before production traffic grows**. It adds:

| Index / object | Helps |
|----------------|-------|
| `videos_public_trending_idx` | Public “trending” sort |
| `videos_title_trgm_idx` (`pg_trgm`) | `ILIKE '%q%'` title search |
| `videos_link_check_due_idx` | Daily link-health cron batch |
| `videos_link_health_broken_idx` | Admin broken-link list |
| `videos_telegram_queue_idx` (refreshed) | Daily auto-post queue (+ `is_active`) |
| `videos_telegram_waiting_idx` | Waiting-count / queue UI |
| `videos_discover_inbox_idx` | Discover pending/draft inbox |
| `videos_source_name_created_at_idx` | Source-scoped admin/scraper lists |
| `video_categories_category_video_idx` | Category → video joins |
| RPC `list_categories_with_counts()` | Nav/category counts without loading all video IDs |
| RPC `list_related_videos(id, limit)` | Watch-page related videos |

Public listing uses an **inner join** on `video_categories` (no giant `.in(id, …)` URL lists). Admin Videos / Discover / Trash APIs are **server-paginated**.

```bash
./scripts/apply_migration.sh 028_performance_indexes.sql
```

## Applying a new migration (maintainer recipe)

1. Write `supabase/migrations/0XX_descriptive_name.sql` (idempotent `if not exists` / `add column if not exists` preferred).  
2. Apply to staging, then prod.  
3. Update app code that reads/writes new columns.  
4. Document in this file + [MAINTENANCE.md](./MAINTENANCE.md) “where to change X” if user-facing.  
5. If config is backupable, extend `lib/admin/backup.ts` sections.  
