-- Editable public navbar links.
create table if not exists public.nav_links (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  href text not null,
  sort_order integer not null default 0,
  is_enabled boolean not null default true,
  open_in_new_tab boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint nav_links_label_len check (char_length(trim(label)) between 1 and 80),
  constraint nav_links_href_len check (char_length(trim(href)) between 1 and 2000)
);

create index if not exists nav_links_public_idx
  on public.nav_links (is_enabled, sort_order, label);

alter table public.nav_links enable row level security;

drop policy if exists "enabled nav links are public" on public.nav_links;
create policy "enabled nav links are public" on public.nav_links
  for select using (is_enabled = true);

drop policy if exists "admins manage nav links" on public.nav_links;
create policy "admins manage nav links" on public.nav_links
  for all using (public.is_admin()) with check (public.is_admin());

insert into public.nav_links (label, href, sort_order, is_enabled)
select v.label, v.href, v.sort_order, true
from (values
  ('Home', '/', 10),
  ('Browse', '/videos', 20),
  ('Trending', '/videos?sort=trending', 30),
  ('Categories', '/videos#categories', 40)
) as v(label, href, sort_order)
where not exists (select 1 from public.nav_links limit 1);
