create extension if not exists pgcrypto;

create type public.video_status as enum ('published', 'rejected', 'failed');
create type public.ad_placement as enum ('above_player', 'below_player', 'sidebar', 'social_bar', 'popunder', 'smartlink');

create table public.videos (
  id uuid primary key default gen_random_uuid(),
  source_name text not null,
  source_url text not null unique,
  title text not null,
  description text,
  stream_url text,
  embed_url text,
  thumbnail_url text,
  slug text not null unique,
  status public.video_status not null default 'published',
  telegram_message_id bigint,
  telegram_posted_at timestamptz,
  views bigint not null default 0 check (views >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint playable_video check (stream_url is not null or embed_url is not null)
);

create table public.ad_slots (
  id uuid primary key default gen_random_uuid(),
  placement public.ad_placement not null,
  provider text not null default 'adsterra' check (provider = 'adsterra'),
  code text not null,
  enabled boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.scrape_runs (
  id uuid primary key default gen_random_uuid(),
  source_name text not null,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  discovered_count integer not null default 0,
  inserted_count integer not null default 0,
  rejected_count integer not null default 0,
  failed_count integer not null default 0,
  error_details jsonb not null default '[]'::jsonb
);

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.admin_users where user_id = auth.uid());
$$;

create or replace function public.bump_video_views(video_id uuid) returns void language sql security definer set search_path = public as $$
  update public.videos set views = views + 1, updated_at = now() where id = video_id and status = 'published';
$$;

alter table public.videos enable row level security;
alter table public.ad_slots enable row level security;
alter table public.admin_users enable row level security;
alter table public.scrape_runs enable row level security;

create policy "published videos are public" on public.videos for select using (status = 'published');
create policy "enabled ad slots are public" on public.ad_slots for select using (enabled = true);
create policy "admins manage ads" on public.ad_slots for all using (public.is_admin()) with check (public.is_admin());
create policy "admins read their membership" on public.admin_users for select using (user_id = auth.uid());
create policy "admins read scrape runs" on public.scrape_runs for select using (public.is_admin());

grant execute on function public.bump_video_views(uuid) to anon, authenticated;
