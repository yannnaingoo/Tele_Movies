-- Telegram channels managed from Admin (multi-channel auto-poster).
create table if not exists public.telegram_channels (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  channel_id text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint telegram_channels_channel_id_unique unique (channel_id)
);

create index if not exists telegram_channels_is_active_idx
  on public.telegram_channels (is_active);

alter table public.telegram_channels enable row level security;

-- Seed the currently working channel (safe to re-run).
insert into public.telegram_channels (name, channel_id, is_active)
values ('18 Plus Of Asia', '-1001268477470', true)
on conflict (channel_id) do nothing;
