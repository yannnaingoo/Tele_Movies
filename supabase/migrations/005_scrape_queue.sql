-- Queue of discovered listing URLs for micro-batch processing (5 per run).
create table if not exists public.scrape_queue (
  id uuid primary key default gen_random_uuid(),
  source_name text not null,
  source_url text not null,
  is_processed boolean not null default false,
  processed_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  constraint scrape_queue_source_url_unique unique (source_name, source_url)
);

create index if not exists scrape_queue_unprocessed_idx
  on public.scrape_queue (source_name, is_processed, created_at);

alter table public.scrape_queue enable row level security;

drop policy if exists "admins manage scrape_queue" on public.scrape_queue;
create policy "admins manage scrape_queue" on public.scrape_queue
  for all using (public.is_admin()) with check (public.is_admin());

-- Ensure xnxx / sxyprn rows exist with working selectors (upsert by name).
insert into public.scraper_sources (name, display_name, base_url, listing_url, is_enabled, max_detail_pages, selectors, notes)
values
(
  'xnxx',
  'XNXX',
  'https://www.xnxx.com/',
  'https://www.xnxx.com/hits/',
  true,
  5,
  $json${
    "listing": {
      "item_selector": "div.mozaique a[href*='/video-'], div.thumb-block a[href*='/video-'], a[href*='/video-']",
      "link_attr": "href",
      "url_regex": null,
      "url_template": null,
      "same_host_only": true,
      "path_regex": "^/video-[^/]+(?:/.*)?$"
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
  'Listing: /hits/ video thumbs. Playback via setVideoUrl* heuristics.'
),
(
  'sxyprn',
  'SxyPrn',
  'https://sxyprn.com/',
  'https://sxyprn.com/',
  true,
  5,
  $json${
    "listing": {
      "item_selector": ".post_el_small a[href*='/post/'], a[href*='/post/']",
      "link_attr": "href",
      "url_regex": null,
      "url_template": null,
      "same_host_only": true,
      "path_regex": "^/post/[^/]+\\.html$"
    },
    "detail": {
      "title_selector": "meta[property='og:title']",
      "title_attr": "content",
      "description_selector": "meta[name=description]",
      "description_attr": "content",
      "thumbnail_selector": "video[poster]",
      "thumbnail_attr": "poster",
      "stream_selector": "video[src], video source[src]",
      "stream_attr": "src",
      "embed_selector": "iframe[src]",
      "embed_attr": "src"
    },
    "fallbacks": {
      "playback_heuristics": true,
      "thumbnail_heuristics": true
    }
  }$json$::jsonb,
  'Listing: .post_el_small /post/{id}.html pages.'
)
on conflict (name) do update set
  display_name = excluded.display_name,
  base_url = excluded.base_url,
  listing_url = excluded.listing_url,
  is_enabled = true,
  max_detail_pages = 5,
  selectors = excluded.selectors,
  notes = excluded.notes,
  updated_at = now();

-- Fix selectors + enable known sites so the worker does not skip them.
update public.scraper_sources
set
  listing_url = 'https://www.xnxx.com/hits/',
  is_enabled = true,
  max_detail_pages = 5,
  selectors = $json${
    "listing": {
      "item_selector": "div.mozaique a[href*='/video-'], div.thumb-block a[href*='/video-'], a[href*='/video-']",
      "link_attr": "href",
      "url_regex": null,
      "url_template": null,
      "same_host_only": true,
      "path_regex": "^/video-[^/]+(?:/.*)?$"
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
  notes = 'Listing: /hits/ video thumbs. Playback via setVideoUrl* heuristics.',
  updated_at = now()
where name = 'xnxx';

update public.scraper_sources
set
  listing_url = 'https://sxyprn.com/',
  is_enabled = true,
  max_detail_pages = 5,
  selectors = $json${
    "listing": {
      "item_selector": ".post_el_small a[href*='/post/'], a[href*='/post/']",
      "link_attr": "href",
      "url_regex": null,
      "url_template": null,
      "same_host_only": true,
      "path_regex": "^/post/[^/]+\\.html$"
    },
    "detail": {
      "title_selector": "meta[property='og:title']",
      "title_attr": "content",
      "description_selector": "meta[name=description]",
      "description_attr": "content",
      "thumbnail_selector": "video[poster]",
      "thumbnail_attr": "poster",
      "stream_selector": "video[src], video source[src]",
      "stream_attr": "src",
      "embed_selector": "iframe[src]",
      "embed_attr": "src"
    },
    "fallbacks": {
      "playback_heuristics": true,
      "thumbnail_heuristics": true
    }
  }$json$::jsonb,
  notes = 'Listing: .post_el_small /post/{id}.html pages.',
  updated_at = now()
where name = 'sxyprn';

update public.scraper_sources
set is_enabled = true, max_detail_pages = 5, updated_at = now()
where name in ('yametsanda', 'mmallcar');
