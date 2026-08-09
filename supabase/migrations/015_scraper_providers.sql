-- Toggleable scrape providers (API + HTML) used by Admin Discover controls.
create table if not exists public.scraper_providers (
  id text primary key,
  display_name text not null,
  kind text not null default 'api',
  is_enabled boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint scraper_providers_id_check check (id ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint scraper_providers_kind_check check (kind in ('api', 'html'))
);

create index if not exists scraper_providers_enabled_idx
  on public.scraper_providers (is_enabled, sort_order);

alter table public.scraper_providers enable row level security;

drop policy if exists "admins manage scraper_providers" on public.scraper_providers;
create policy "admins manage scraper_providers" on public.scraper_providers
  for all using (public.is_admin()) with check (public.is_admin());

-- Service role (Python worker) bypasses RLS; still allow authenticated admin clients.
insert into public.scraper_providers (id, display_name, kind, is_enabled, sort_order) values
  ('eporner', 'EPorner', 'api', true, 10),
  ('redtube', 'RedTube', 'api', true, 20),
  ('xnxx', 'XNXX', 'html', true, 30),
  ('xvideos', 'XVideos', 'html', true, 40)
on conflict (id) do update set
  display_name = excluded.display_name,
  kind = excluded.kind,
  sort_order = excluded.sort_order,
  updated_at = now();

-- Ensure XVideos exists as an HTML scraper source (selectors mirror XNXX player JS).
insert into public.scraper_sources (name, display_name, base_url, listing_url, is_enabled, max_detail_pages, selectors, notes)
values (
  'xvideos',
  'XVideos',
  'https://www.xvideos.com/',
  'https://www.xvideos.com/',
  true,
  5,
  $json${
    "listing": {
      "item_selector": "div.mozaique a[href*='/video.'], div.thumb-block a[href*='/video.'], a[href*='/video.']",
      "link_attr": "href",
      "url_regex": null,
      "url_template": null,
      "same_host_only": true,
      "path_regex": "^/video\\.[0-9]+(?:/.*)?$"
    },
    "detail": {
      "title_selector": "meta[property='og:title']",
      "title_attr": "content",
      "description_selector": "meta[name=description]",
      "description_attr": "content",
      "thumbnail_selector": "meta[property='og:image']",
      "thumbnail_attr": "content",
      "stream_selector": "video source[src], video[src]",
      "stream_attr": "src",
      "embed_selector": "iframe[src]",
      "embed_attr": "src"
    },
    "fallbacks": {
      "playback_heuristics": true,
      "thumbnail_heuristics": true
    }
  }$json$::jsonb,
  'Listing: homepage / search. Playback via html5player.setVideoUrl* heuristics.'
)
on conflict (name) do update set
  display_name = excluded.display_name,
  base_url = excluded.base_url,
  selectors = excluded.selectors,
  notes = excluded.notes,
  updated_at = now();
