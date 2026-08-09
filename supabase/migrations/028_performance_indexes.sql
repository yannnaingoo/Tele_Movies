-- Performance indexes + SQL helpers for large video catalogs (10k–100k+ rows).
-- Apply after 027_link_health_settings.sql.

-- ---------------------------------------------------------------------------
-- Extensions
-- ---------------------------------------------------------------------------
create extension if not exists pg_trgm;

-- ---------------------------------------------------------------------------
-- Videos: public feed / admin / cron hot paths
-- ---------------------------------------------------------------------------

-- Trending public feed (sort by views, then created_at).
create index if not exists videos_public_trending_idx
  on public.videos (views desc, created_at desc)
  where status = 'published' and deleted_at is null and is_active = true;

-- Substring / ILIKE title search (admin + public q=).
create index if not exists videos_title_trgm_idx
  on public.videos using gin (title gin_trgm_ops);

-- Link-health cron: oldest-checked published active videos first.
create index if not exists videos_link_check_due_idx
  on public.videos (link_last_checked_at asc nulls first, created_at asc)
  where status = 'published' and deleted_at is null and is_active = true;

-- Admin list of broken / flagged videos.
create index if not exists videos_link_health_broken_idx
  on public.videos (link_last_checked_at desc nulls last)
  where deleted_at is null
    and (is_active = false or link_check_fail_count >= 1);

-- Refresh Telegram queue index to include is_active (matches dailyPost queries).
drop index if exists videos_telegram_queue_idx;
create index videos_telegram_queue_idx
  on public.videos (telegram_skip_auto, telegram_queue_position nulls last, created_at)
  where status = 'published'
    and telegram_posted_at is null
    and deleted_at is null
    and is_active = true;

-- Waiting-queue counts / listings (posted_at null).
create index if not exists videos_telegram_waiting_idx
  on public.videos (created_at asc)
  where status = 'published'
    and telegram_posted_at is null
    and deleted_at is null
    and telegram_skip_auto = false;

-- Discover inbox (pending / draft).
create index if not exists videos_discover_inbox_idx
  on public.videos (created_at desc)
  where status in ('pending', 'draft') and deleted_at is null;

-- Source lookups used by scrapers (unique already exists on source_url; add source_name filters).
create index if not exists videos_source_name_created_at_idx
  on public.videos (source_name, created_at desc);

-- ---------------------------------------------------------------------------
-- Junction table: category → videos (covering for joins)
-- ---------------------------------------------------------------------------
create index if not exists video_categories_category_video_idx
  on public.video_categories (category_id, video_id);

-- ---------------------------------------------------------------------------
-- RPC: category list with published counts (avoids loading all video ids)
-- ---------------------------------------------------------------------------
create or replace function public.list_categories_with_counts()
returns table (
  id uuid,
  slug text,
  name text,
  sort_order integer,
  video_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.id,
    c.slug,
    c.name,
    c.sort_order,
    count(v.id)::bigint as video_count
  from public.categories c
  left join public.video_categories vc on vc.category_id = c.id
  left join public.videos v
    on v.id = vc.video_id
    and v.status = 'published'
    and v.deleted_at is null
    and coalesce(v.is_active, true) = true
  group by c.id, c.slug, c.name, c.sort_order
  order by c.sort_order, c.name;
$$;

revoke all on function public.list_categories_with_counts() from public;
grant execute on function public.list_categories_with_counts() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- RPC: related videos by shared categories (avoids pulling entire category graphs)
-- ---------------------------------------------------------------------------
create or replace function public.list_related_videos(
  p_video_id uuid,
  p_limit integer default 12
)
returns table (
  id uuid,
  title text,
  thumbnail_url text,
  created_at timestamptz,
  views bigint,
  overlap integer
)
language sql
stable
security definer
set search_path = public
as $$
  with own as (
    select vc.category_id
    from public.video_categories vc
    where vc.video_id = p_video_id
  ),
  peers as (
    select
      vc.video_id,
      count(*)::integer as overlap
    from public.video_categories vc
    inner join own on own.category_id = vc.category_id
    where vc.video_id <> p_video_id
    group by vc.video_id
    order by count(*) desc
    limit greatest(80, least(coalesce(p_limit, 12), 24) * 6)
  )
  select
    v.id,
    v.title,
    v.thumbnail_url,
    v.created_at,
    v.views,
    peers.overlap
  from peers
  inner join public.videos v on v.id = peers.video_id
  where v.status = 'published'
    and v.deleted_at is null
    and coalesce(v.is_active, true) = true
  order by peers.overlap desc, v.views desc, v.created_at desc
  limit least(greatest(coalesce(p_limit, 12), 1), 24);
$$;

revoke all on function public.list_related_videos(uuid, integer) from public;
grant execute on function public.list_related_videos(uuid, integer) to anon, authenticated, service_role;

comment on function public.list_categories_with_counts() is
  'Public category list with counts of published, active, non-trashed videos.';
comment on function public.list_related_videos(uuid, integer) is
  'Related videos ranked by shared category overlap for watch-page recommendations.';
