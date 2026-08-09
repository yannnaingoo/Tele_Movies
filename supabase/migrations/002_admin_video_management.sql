-- Run this after 001_initial_schema.sql in the Supabase SQL Editor.
create policy "admins manage videos" on public.videos
  for all using (public.is_admin()) with check (public.is_admin());
