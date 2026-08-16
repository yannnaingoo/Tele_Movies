# Admin console

Base URL: `/admin/*`. Navigation is defined in `components/admin/nav.ts`.

## Pages

| Path | Purpose |
|------|---------|
| `/admin/login` | Username/password login; **first-admin bootstrap** when `admin_users` is empty |
| `/admin/forgot-password`, `/admin/reset-password` | Email reset (SMTP required) |
| `/admin/videos` | Publish, edit, queue-related video actions |
| `/admin/trash` | Restore / permanent delete |
| `/admin/link-health` | Broken-link settings, manual check, reactivate |
| `/admin/categories` | Public filter categories |
| `/admin/navigation` | Public header links |
| `/admin/discover` | Review discoveries; **Run scraper now** |
| `/admin/sources` | `scraper_sources` CRUD / auto-detect |
| `/admin/telegram` | Channels, schedule, health, queue, logs |
| `/admin/titles` | Telegram title pool + mmallcar sync |
| `/admin/ads` | Adsterra placements / smartlink threshold |
| `/admin/appearance` | Themes, colors, layout |
| `/admin/settings/site` | Site identity (name, logo) |
| `/admin/admins` | Multi-admin users |
| `/admin/logs` | Admin audit trail |
| `/admin/backup` | JSON export / import of config packs |

## Common workflows

### Publish scraped content

1. Ensure Python worker is running and `SCRAPER_TRIGGER_*` is set.  
2. **Sources** — enable providers/sites.  
3. **Discover → Run scraper**.  
4. Review discoveries → publish.  
5. Confirm on public home/watch.

### Configure daily Telegram

1. **Telegram** — add channels; bot must be admin.  
2. Set schedule times (Yangon); save once.  
3. Optionally edit per-channel captions.  
4. **Telegram Titles** — seed or sync titles.  
5. Watch **Schedule Health** after the next cron window.  
6. Use **Post now** on a slot to verify without waiting.

### Fix broken streams

1. **Link Health** — choose `disable` (default), `unpublish`, or `flag_only`.  
2. Run check now, or wait for daily cron.  
3. Reactivate fixed videos from the same page.  
4. Or soft-delete via **Trash** if content should leave the catalog.

### Restyle the public site

1. **Appearance** — theme / layout.  
2. **Site settings** — brand/logo.  
3. **Navigation** — header links.  
4. **Ads** — placements and smartlink click threshold.

### Backup before risky changes

1. **Backup / Export** — export Telegram (+ ops/site) pack.  
2. Store the JSON off-site.  
3. After changes, import selective sections if needed.  

Videos are **not** included in the JSON backup — use DB dumps for full content.

## Auth model

- Password hashes in `admin_users` (migrations `009`+`010`; privileges in `029`).  
- Session cookie signed with `ADMIN_SESSION_SECRET`.  
- **First admin:** when the table is empty, `/admin/login` bootstraps a `superadmin` only if the submitted bootstrap secret matches `ADMIN_BOOTSTRAP_SECRET` or `ADMIN_SESSION_SECRET`. After one admin exists, create requires a signed-in session.  
- Admin APIs call Supabase with **service role**. Never use the anon key for admin writes.  
- Activity may be written to `admin_logs`.

## Mobile admin

`AdminChrome` provides a drawer nav with scroll lock, Escape to close, and safe-area padding. Shared admin CSS is in `app/globals.css`. Prefer full-width action buttons in dialogs on small screens.

## APIs used by admin UI

Most pages call matching `/api/admin/...` routes (videos, discover, sources, telegram, titles, ads, categories, nav-links, link-health, backup, logs, admins). Prefer extending those routes rather than querying Supabase from the browser with privileged keys.  
