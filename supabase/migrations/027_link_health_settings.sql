-- Configurable broken-link auto-actions.
create table if not exists public.link_health_settings (
  id integer primary key default 1 check (id = 1),
  enabled boolean not null default true,
  -- disable = hide via is_active; unpublish = is_active=false + status=draft; flag_only = record only
  action text not null default 'disable'
    check (action in ('disable', 'unpublish', 'flag_only')),
  fail_threshold integer not null default 2
    check (fail_threshold >= 1 and fail_threshold <= 10),
  batch_limit integer not null default 40
    check (batch_limit >= 1 and batch_limit <= 100),
  updated_at timestamptz not null default now()
);

alter table public.link_health_settings enable row level security;

drop policy if exists "admins manage link health settings" on public.link_health_settings;
create policy "admins manage link health settings" on public.link_health_settings
  for all using (public.is_admin()) with check (public.is_admin());

insert into public.link_health_settings (id, enabled, action, fail_threshold, batch_limit)
values (1, true, 'disable', 2, 40)
on conflict (id) do nothing;

comment on table public.link_health_settings is
  'Singleton config for broken-link cron auto-actions (disable / unpublish / flag_only).';
