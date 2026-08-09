-- Categories + many-to-many video links for public filtering.
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint categories_slug_check check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$')
);

create table if not exists public.video_categories (
  video_id uuid not null references public.videos(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (video_id, category_id)
);

create index if not exists video_categories_category_id_idx on public.video_categories (category_id);
create index if not exists video_categories_video_id_idx on public.video_categories (video_id);
create index if not exists categories_sort_order_idx on public.categories (sort_order, name);

alter table public.categories enable row level security;
alter table public.video_categories enable row level security;

drop policy if exists "categories are public" on public.categories;
create policy "categories are public" on public.categories
  for select using (true);

drop policy if exists "admins manage categories" on public.categories;
create policy "admins manage categories" on public.categories
  for all using (public.is_admin()) with check (public.is_admin());

-- Public can read junction rows only for published, non-trashed videos.
drop policy if exists "video categories are public for published videos" on public.video_categories;
create policy "video categories are public for published videos" on public.video_categories
  for select using (
    exists (
      select 1 from public.videos v
      where v.id = video_id
        and v.status = 'published'
        and v.deleted_at is null
    )
  );

drop policy if exists "admins manage video categories" on public.video_categories;
create policy "admins manage video categories" on public.video_categories
  for all using (public.is_admin()) with check (public.is_admin());

insert into public.categories (slug, name, sort_order) values
  ('action', 'Action', 10),
  ('drama', 'Drama', 20),
  ('comedy', 'Comedy', 30),
  ('romance', 'Romance', 40),
  ('horror', 'Horror', 50),
  ('myanmar', 'Myanmar', 60),
  ('asian', 'Asian', 70),
  ('amateur', 'Amateur', 80)
on conflict (slug) do update set
  name = excluded.name,
  sort_order = excluded.sort_order;

-- Best-effort auto-tag for existing published videos (Myanmar / Asian keywords).
insert into public.video_categories (video_id, category_id)
select v.id, c.id
from public.videos v
cross join public.categories c
where v.status = 'published'
  and v.deleted_at is null
  and c.slug = 'myanmar'
  and (
    v.title ~* 'myanmar|burma|မြန်မာ'
    or coalesce(v.description, '') ~* 'myanmar|burma|မြန်မာ'
    or v.source_name in ('yametsanda', 'mmallcar')
  )
on conflict do nothing;

insert into public.video_categories (video_id, category_id)
select v.id, c.id
from public.videos v
cross join public.categories c
where v.status = 'published'
  and v.deleted_at is null
  and c.slug = 'asian'
  and (
    v.title ~* 'japan|japanese|korea|korean|china|chinese|thai|asia|asian'
    or coalesce(v.description, '') ~* 'japan|japanese|korea|korean|asia|asian'
  )
on conflict do nothing;
