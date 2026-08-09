-- Extra scrape-friendly categories used by Admin Discover category scraper.
insert into public.categories (slug, name, sort_order) values
  ('japanese', 'Japanese', 75),
  ('milf', 'MILF', 85),
  ('3d-animation', '3D Animation', 90)
on conflict (slug) do update set
  name = excluded.name,
  sort_order = excluded.sort_order;
