-- Dynamic scraper sources managed from the admin dashboard.
create table if not exists public.scraper_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  display_name text not null,
  base_url text not null,
  listing_url text not null,
  is_enabled boolean not null default false,
  max_detail_pages integer not null default 60 check (max_detail_pages > 0),
  selectors jsonb not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint scraper_sources_name_slug check (name ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint scraper_sources_base_url_https check (base_url like 'https://%'),
  constraint scraper_sources_listing_url_https check (listing_url like 'https://%')
);

create index if not exists scraper_sources_enabled_idx on public.scraper_sources (is_enabled);

alter table public.scraper_sources enable row level security;

create policy "admins manage scraper_sources" on public.scraper_sources
  for all using (public.is_admin()) with check (public.is_admin());

-- Seed existing hard-coded scrapers so cutover preserves behavior.
insert into public.scraper_sources (name, display_name, base_url, listing_url, is_enabled, max_detail_pages, selectors, notes)
values
(
  'yametsanda',
  'YametSanda',
  'https://yametsanda.com/',
  'https://yametsanda.com/',
  true,
  60,
  $json${
    "listing": {
      "item_selector": "article a[href], h2 a[href], h3 a[href], .entry-title a[href], a[rel='bookmark']",
      "link_attr": "href",
      "url_regex": null,
      "url_template": null,
      "same_host_only": true,
      "path_regex": "^/\\d+/?$"
    },
    "detail": {
      "title_selector": "h1.entry-title, h1",
      "title_attr": null,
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
  'WordPress numeric permalinks; seeded from legacy YametSandaScraper.'
),
(
  'mmallcar',
  'MMAllCar',
  'https://mmallcar.com/',
  'https://mmallcar.com/',
  true,
  60,
  $json${
    "listing": {
      "item_selector": ".video-card[onclick], [onclick*='view?id=']",
      "link_attr": "onclick",
      "url_regex": "view\\?id=(\\d+)",
      "url_template": "view?id={1}",
      "same_host_only": true,
      "path_regex": null
    },
    "detail": {
      "title_selector": "meta[property='og:title']",
      "title_attr": "content",
      "description_selector": "meta[name=description]",
      "description_attr": "content",
      "thumbnail_selector": "video[poster]",
      "thumbnail_attr": "poster",
      "stream_selector": "video[data-original-src]",
      "stream_attr": "data-original-src",
      "embed_selector": "iframe[src]",
      "embed_attr": "src"
    },
    "fallbacks": {
      "playback_heuristics": true,
      "thumbnail_heuristics": true
    }
  }$json$::jsonb,
  'Listing cards use onclick view?id=N; seeded from legacy MMAllCarScraper.'
)
on conflict (name) do nothing;
