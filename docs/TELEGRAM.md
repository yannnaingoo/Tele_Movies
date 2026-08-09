# Telegram posting

Owned by the **Next.js** app (not the Python worker in normal setups).

## Concepts

| Concept | Behavior |
|---------|----------|
| **Schedule times** | List of `HH:MM` in `Asia/Yangon` on `telegram_post_settings` |
| **One slot = one video** | Each due time posts exactly **one** video to **all** active channels |
| **Daily repeat** | After you save times once, slots fire every day automatically |
| **schedule_state** | Tracks which slots already ran for today’s Yangon date |
| **Titles pool** | `telegram_titles` preferred for captions; Groq can localize as fallback |
| **Channel captions** | Optional `caption_override` + `caption_style` per channel |
| **Cron health** | Heartbeats in `cron_health` for Admin Schedule Health |

Migrations: `012`, `013`, `016`, `019`, `023`–`026`.

## Admin UI (`/admin/telegram`)

- Channels: add/edit chat IDs, active flag, **Caption** editor.  
- Schedule card: add/remove times, save, **Post now** per slot.  
- Schedule Health card: last cron success/failure, due slots.  
- Queue management / analytics: collapsed by default.  

Titles pool: `/admin/titles` (manual + **Sync Titles from Source** via Playwright mmallcar).

## Core code

| File | Role |
|------|------|
| `lib/telegram/dailyPost.ts` | Select next eligible video; send to channels |
| `lib/telegram/postSettings.ts` | Load/save schedule + state |
| `lib/telegram/scheduleHealth.ts` | Record/read cron health |
| `app/api/cron/telegram-post/route.ts` | Cron entry |
| `app/api/admin/telegram/settings/route.ts` | Admin settings API |
| `app/api/admin/telegram/post-now/route.ts` | Manual / per-slot post |
| `app/api/admin/telegram/schedule-health/route.ts` | Health JSON |
| `app/admin/telegram/schedule-card.tsx` | Schedule UI |
| `app/admin/telegram/schedule-health-card.tsx` | Health UI |

## Caption styles (`telegram_channels`)

Typical values (see migration `025`):

- `default` — standard title + site buttons  
- `title_override` — use channel override as title line  
- `full_override` — replace caption more aggressively with override text  

Exact assembly is in the Telegram caption helpers under `lib/telegram/`.

## Eligibility for auto-post

Rough rules (confirm in `dailyPost.ts` when changing behavior):

- Published, not trashed, active  
- Not yet posted (or not excluded from queue)  
- Respects manual queue ordering / skip flags from migration `016`  

## Cron

`vercel.json`: every 15 minutes → `/api/cron/telegram-post`.

The handler:

1. Authenticates with `CRON_SECRET`.  
2. Loads Yangon “now” and configured `schedule_times`.  
3. If a slot is due and not in today’s `schedule_state`, posts one video.  
4. Updates `schedule_state` + `cron_health`.  

Vercel Hobby may limit cron frequency — use Pro or an external cron hitting the same URL with the secret.

## Manual testing

```bash
curl -sS -H "Authorization: Bearer $CRON_SECRET" \
  "$NEXT_PUBLIC_SITE_URL/api/cron/telegram-post"
```

Or use **Post now** next to a schedule slot in admin (does not require waiting for cron).

## Env

- `TELEGRAM_BOT_TOKEN` (required)  
- `TELEGRAM_SITE_URL` (public HTTPS for Watch buttons)  
- `TELEGRAM_CHANNEL_ID` (fallback only)  
- `GROQ_API_KEY` (optional localization)  

Bot must be an **admin** in each target channel.

## Related

- [CRONS_AND_OPS.md](./CRONS_AND_OPS.md)  
- [BACKUP.md](./BACKUP.md) — export Telegram pack  
- [ADMIN.md](./ADMIN.md)  
