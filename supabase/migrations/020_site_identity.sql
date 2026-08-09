-- Site brand / logo identity (singleton).
create table if not exists public.site_identity (
  id integer primary key default 1 check (id = 1),
  logo_type text not null default 'text',
  site_name text not null default 'Video Watch',
  logo_image_url text,
  updated_at timestamptz not null default now(),
  constraint site_identity_logo_type_check check (logo_type in ('text', 'image')),
  constraint site_identity_site_name_len check (char_length(trim(site_name)) between 1 and 80)
);

alter table public.site_identity enable row level security;

drop policy if exists "site identity is public readable" on public.site_identity;
create policy "site identity is public readable" on public.site_identity
  for select using (true);

drop policy if exists "admins manage site identity" on public.site_identity;
create policy "admins manage site identity" on public.site_identity
  for all using (public.is_admin()) with check (public.is_admin());

insert into public.site_identity (id, logo_type, site_name, logo_image_url)
values (1, 'text', 'Video Watch', null)
on conflict (id) do nothing;
