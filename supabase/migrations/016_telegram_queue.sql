-- Manual Telegram queue ordering + ability to exclude a video from auto-post.
alter table public.videos
  add column if not exists telegram_queue_position integer;

alter table public.videos
  add column if not exists telegram_skip_auto boolean not null default false;

create index if not exists videos_telegram_queue_idx
  on public.videos (telegram_skip_auto, telegram_queue_position nulls last, created_at)
  where status = 'published' and telegram_posted_at is null and deleted_at is null;

comment on column public.videos.telegram_queue_position is
  'Lower values post first. NULL falls back to created_at (FIFO).';
comment on column public.videos.telegram_skip_auto is
  'When true, excluded from cron/daily queue until re-added or posted manually.';
