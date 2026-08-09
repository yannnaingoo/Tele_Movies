-- Managed Burmese titles for Telegram auto-posts.
create table if not exists public.telegram_titles (
  id uuid primary key default gen_random_uuid(),
  title text not null unique,
  is_pinned boolean not null default false,
  used_count integer not null default 0 check (used_count >= 0),
  created_at timestamptz not null default now(),
  constraint telegram_titles_title_nonempty check (char_length(btrim(title)) > 0)
);

create index if not exists telegram_titles_pinned_idx
  on public.telegram_titles (is_pinned desc, created_at asc)
  where is_pinned = true;

create index if not exists telegram_titles_unused_idx
  on public.telegram_titles (used_count asc, created_at asc);

alter table public.telegram_titles enable row level security;

drop policy if exists "admins manage telegram titles" on public.telegram_titles;
create policy "admins manage telegram titles" on public.telegram_titles
  for all using (public.is_admin()) with check (public.is_admin());

comment on table public.telegram_titles is
  'Reusable Burmese caption titles for Telegram auto-posting (pinned preferred, then unused, then random).';
