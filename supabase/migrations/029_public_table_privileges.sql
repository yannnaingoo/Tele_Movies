-- Explicit PostgreSQL privileges for a fresh Supabase project.
-- Repo migrations 001–028 define tables + RLS but do not GRANT table access.
-- Without this, PostgREST queries as `anon` fail with:
--   permission denied for table videos
--
-- Security model:
--   GRANT  = role may touch the relation at all
--   RLS    = which rows / which operations are allowed
-- service_role bypasses RLS but still needs table privileges.
--
-- Idempotent: safe to re-run.

grant usage on schema public to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Public catalog / UI (anon + authenticated: SELECT only; RLS still applies)
-- ---------------------------------------------------------------------------
grant select on table public.videos to anon, authenticated;
grant select on table public.ad_slots to anon, authenticated;
grant select on table public.categories to anon, authenticated;
grant select on table public.video_categories to anon, authenticated;
grant select on table public.nav_links to anon, authenticated;
grant select on table public.ui_settings to anon, authenticated;
grant select on table public.site_identity to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Server-side / admin (service_role only — Next.js createAdminDataClient)
-- No SELECT/INSERT/... for anon or authenticated on these tables.
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on table public.videos to service_role;
grant select, insert, update, delete on table public.ad_slots to service_role;
grant select, insert, update, delete on table public.categories to service_role;
grant select, insert, update, delete on table public.video_categories to service_role;
grant select, insert, update, delete on table public.nav_links to service_role;
grant select, insert, update, delete on table public.ui_settings to service_role;
grant select, insert, update, delete on table public.site_identity to service_role;

grant select, insert, update, delete on table public.admin_users to service_role;
grant select, insert, update, delete on table public.admin_logs to service_role;

grant select, insert, update, delete on table public.scrape_runs to service_role;
grant select, insert, update, delete on table public.scraper_sources to service_role;
grant select, insert, update, delete on table public.scrape_queue to service_role;
grant select, insert, update, delete on table public.scraper_providers to service_role;

grant select, insert, update, delete on table public.telegram_channels to service_role;
grant select, insert, update, delete on table public.telegram_post_buttons to service_role;
grant select, insert, update, delete on table public.telegram_post_settings to service_role;
grant select, insert, update, delete on table public.telegram_logs to service_role;
grant select, insert, update, delete on table public.telegram_titles to service_role;
grant select, insert, update, delete on table public.link_health_settings to service_role;

-- Legacy Auth membership table from migration 009 rename (may be absent on brand-new DBs).
do $$
begin
  if to_regclass('public.supabase_admin_users') is not null then
    execute 'grant select, insert, update, delete on table public.supabase_admin_users to service_role';
  end if;
end $$;

-- Sequences (if any identity/serial columns exist now or later).
grant usage, select on all sequences in schema public to service_role;
grant usage, select on all sequences in schema public to anon, authenticated;

-- Future tables created by the current role inherit sensible defaults.
alter default privileges in schema public
  grant select on tables to anon, authenticated;
alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to anon, authenticated, service_role;

-- Keep RPC execute grants (also in 001 / 028); re-assert for fresh projects.
do $$
begin
  if to_regprocedure('public.bump_video_views(uuid)') is not null then
    execute 'grant execute on function public.bump_video_views(uuid) to anon, authenticated, service_role';
  end if;
  if to_regprocedure('public.list_categories_with_counts()') is not null then
    execute 'grant execute on function public.list_categories_with_counts() to anon, authenticated, service_role';
  end if;
  if to_regprocedure('public.list_related_videos(uuid, integer)') is not null then
    execute 'grant execute on function public.list_related_videos(uuid, integer) to anon, authenticated, service_role';
  end if;
end $$;
