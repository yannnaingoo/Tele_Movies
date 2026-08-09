-- Admin-configurable Telegram daily post limit + Yangon schedule slots.
alter table public.telegram_post_settings
  add column if not exists daily_limit integer not null default 3
    check (daily_limit >= 1 and daily_limit <= 20);

alter table public.telegram_post_settings
  add column if not exists schedule_times text[] not null default array['15:30']::text[];

alter table public.telegram_post_settings
  add column if not exists timezone text not null default 'Asia/Yangon';

-- Tracks which schedule slots have already fired today (YYYY-MM-DD + HH:MM list).
alter table public.telegram_post_settings
  add column if not exists schedule_state jsonb not null default '{}'::jsonb;

comment on column public.telegram_post_settings.daily_limit is
  'Mirrors schedule_times length (one video per scheduled time per day).';

comment on column public.telegram_post_settings.schedule_times is
  'HH:MM slots in Asia/Yangon. Each slot posts exactly 1 video to all active channels.';

comment on column public.telegram_post_settings.schedule_state is
  'Runtime: { "date": "YYYY-MM-DD", "slots": ["HH:MM", ...] } for slots completed today.';

-- Ensure singleton row exists with sensible defaults.
insert into public.telegram_post_settings (id, include_category_buttons, daily_limit, schedule_times, timezone)
values (1, true, 3, array['15:30']::text[], 'Asia/Yangon')
on conflict (id) do update
set
  daily_limit = coalesce(public.telegram_post_settings.daily_limit, excluded.daily_limit),
  schedule_times = case
    when public.telegram_post_settings.schedule_times is null
      or cardinality(public.telegram_post_settings.schedule_times) = 0
    then excluded.schedule_times
    else public.telegram_post_settings.schedule_times
  end,
  timezone = coalesce(nullif(public.telegram_post_settings.timezone, ''), excluded.timezone);
