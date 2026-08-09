-- Run after the previous migrations.
alter type public.video_status add value if not exists 'pending';
alter type public.video_status add value if not exists 'draft';

create index if not exists videos_status_created_at_idx on public.videos(status, created_at desc);

-- Admins can view pending and draft discoveries; the public policy remains published-only.
create policy "admins view all videos" on public.videos
  for select using (public.is_admin());
