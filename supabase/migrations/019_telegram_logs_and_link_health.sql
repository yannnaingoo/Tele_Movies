-- Telegram broadcast analytics + video stream health flag.

create table if not exists public.telegram_logs (
  id uuid primary key default gen_random_uuid(),
  video_id uuid references public.videos (id) on delete set null,
  video_title text,
  channel_db_id uuid references public.telegram_channels (id) on delete set null,
  channel_name text,
  channel_id text,
  status text not null,
  error_message text,
  message_id bigint,
  source text not null default 'cron',
  posted_at timestamptz not null default now(),
  constraint telegram_logs_status_check check (status in ('SUCCESS', 'FAILED')),
  constraint telegram_logs_source_check check (source in ('cron', 'manual'))
);

create index if not exists telegram_logs_posted_at_idx
  on public.telegram_logs (posted_at desc);

create index if not exists telegram_logs_status_idx
  on public.telegram_logs (status);

create index if not exists telegram_logs_video_id_idx
  on public.telegram_logs (video_id);

alter table public.telegram_logs enable row level security;

drop policy if exists "admins read telegram logs" on public.telegram_logs;
create policy "admins read telegram logs" on public.telegram_logs
  for select using (public.is_admin());

drop policy if exists "admins manage telegram logs" on public.telegram_logs;
create policy "admins manage telegram logs" on public.telegram_logs
  for all using (public.is_admin()) with check (public.is_admin());

-- Soft-hide broken streams from the public site without trashing rows.
alter table public.videos
  add column if not exists is_active boolean not null default true,
  add column if not exists link_check_fail_count integer not null default 0,
  add column if not exists link_last_checked_at timestamptz,
  add column if not exists link_last_status text;

create index if not exists videos_is_active_idx
  on public.videos (is_active)
  where is_active = false;

drop index if exists videos_public_feed_idx;
create index videos_public_feed_idx
  on public.videos (created_at desc)
  where status = 'published' and deleted_at is null and is_active = true;

drop policy if exists "published videos are public" on public.videos;
create policy "published videos are public" on public.videos
  for select using (
    status = 'published'
    and deleted_at is null
    and is_active = true
  );

create or replace function public.bump_video_views(video_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.videos
  set views = views + 1, updated_at = now()
  where id = video_id
    and status = 'published'
    and deleted_at is null
    and is_active = true;
$$;
