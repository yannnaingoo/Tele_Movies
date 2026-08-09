-- Singleton site UI theme + color customization.
create table if not exists public.ui_settings (
  id integer primary key default 1 check (id = 1),
  theme text not null default 'modern-dark',
  primary_color text not null default '#f59e0b',
  background_color text not null default '#09090b',
  surface_color text not null default '#18181b',
  text_color text not null default '#fafafa',
  muted_text_color text not null default '#a1a1aa',
  updated_at timestamptz not null default now(),
  constraint ui_settings_theme_check check (
    theme in ('modern-dark', 'netflix', 'minimal')
  ),
  constraint ui_settings_primary_hex check (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  constraint ui_settings_bg_hex check (background_color ~ '^#[0-9A-Fa-f]{6}$'),
  constraint ui_settings_surface_hex check (surface_color ~ '^#[0-9A-Fa-f]{6}$'),
  constraint ui_settings_text_hex check (text_color ~ '^#[0-9A-Fa-f]{6}$'),
  constraint ui_settings_muted_hex check (muted_text_color ~ '^#[0-9A-Fa-f]{6}$')
);

alter table public.ui_settings enable row level security;

drop policy if exists "ui settings are public readable" on public.ui_settings;
create policy "ui settings are public readable" on public.ui_settings
  for select using (true);

drop policy if exists "admins manage ui settings" on public.ui_settings;
create policy "admins manage ui settings" on public.ui_settings
  for all using (public.is_admin()) with check (public.is_admin());

insert into public.ui_settings (
  id, theme, primary_color, background_color, surface_color, text_color, muted_text_color
) values (
  1, 'modern-dark', '#f59e0b', '#09090b', '#18181b', '#fafafa', '#a1a1aa'
)
on conflict (id) do nothing;
