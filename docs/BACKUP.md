# Backup / export

Admin page: `/admin/backup`.  
Implementation: `lib/admin/backup.ts`.  
API: `GET` / `POST` `/api/admin/backup`.

## What it covers

JSON packs of **configuration**, not the video catalog.

| Section ID | Group | Contents |
|------------|-------|----------|
| `telegram_channels` | telegram | Channels, active flags, caption overrides |
| `telegram_titles` | telegram | Title pool (pins / usage metadata) |
| `telegram_post_settings` | telegram | Schedule times, cron health, toggles |
| `telegram_post_buttons` | telegram | Inline keyboard templates |
| `link_health_settings` | ops | Broken-link auto-action config |
| `ui_settings` | site | Theme / colors / layout |
| `site_identity` | site | Brand / logo fields |
| `categories` | site | Category definitions |
| `nav_links` | site | Public navigation |

`BACKUP_VERSION` in `backup.ts` should be bumped when the JSON shape changes incompatibly.

## Export

1. Open **Backup / Export**.  
2. Select sections (Telegram pack is the usual pre-change safety net).  
3. Download JSON and store securely (may contain channel IDs and caption text).

## Import

1. Upload a previously exported file.  
2. Choose which sections to apply.  
3. Confirm — import **overwrites** singleton/config rows for selected sections.

Prefer importing Telegram settings on a staging project first when possible.

## What is not included

- `videos` and media URLs  
- `telegram_logs` / scrape run history (unless added later)  
- Admin password hashes (do not expect full disaster recovery from this tool alone)  
- Supabase Auth users (password admins live in `admin_users`)

For full disaster recovery: Supabase backups / `pg_dump` + this JSON for quick config restore.

## Extending backup

When adding a new singleton or config table:

1. Add migration.  
2. Add a `BackupSectionId` + export/import handlers in `lib/admin/backup.ts`.  
3. Surface the section on `/admin/backup`.  
4. Update this doc and [DATABASE.md](./DATABASE.md).  
