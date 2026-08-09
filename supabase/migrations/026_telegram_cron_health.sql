-- Cron / schedule health tracker for Telegram auto-poster.
alter table public.telegram_post_settings
  add column if not exists cron_health jsonb not null default '{}'::jsonb;

comment on column public.telegram_post_settings.cron_health is
  'Runtime cron heartbeat: lastHitAt, lastOutcome, lastSkippedReason, lastError, hitCountToday, etc.';
