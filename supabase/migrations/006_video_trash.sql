-- Soft-delete / recycle bin for published videos.
alter table public.videos
  add column if not exists deleted_at timestamptz;

create index if not exists videos_deleted_at_idx
  on public.videos (deleted_at)
  where deleted_at is not null;

create index if not exists videos_public_feed_idx
  on public.videos (created_at desc)
  where status = 'published' and deleted_at is null;

-- Public can only see non-trashed published videos.
drop policy if exists "published videos are public" on public.videos;
create policy "published videos are public" on public.videos
  for select using (status = 'published' and deleted_at is null);

-- Do not increment views for trashed videos.
create or replace function public.bump_video_views(video_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.videos
  set views = views + 1, updated_at = now()
  where id = video_id
    and status = 'published'
    and deleted_at is null;
$$;
