-- Expand UI layouts for Theme 4 / Theme 5 and unified drawer nav.
alter table public.ui_settings
  drop constraint if exists ui_settings_theme_check;

alter table public.ui_settings
  add constraint ui_settings_theme_check check (
    theme in (
      'modern-dark',
      'netflix',
      'minimal',
      'compact-grid',
      'card-feed'
    )
  );

alter table public.ui_settings
  drop constraint if exists ui_settings_layout_style_check;

alter table public.ui_settings
  add constraint ui_settings_layout_style_check check (
    layout_style in (
      'modern_grid',
      'netflix_slider',
      'minimal_compact',
      'compact_grid',
      'card_feed'
    )
  );

alter table public.ui_settings
  drop constraint if exists ui_settings_nav_style_check;

alter table public.ui_settings
  add constraint ui_settings_nav_style_check check (
    nav_style in (
      'top_bar',
      'top_dropdown',
      'side_sidebar',
      'top_drawer'
    )
  );

-- Prefer simplified drawer nav for existing sites.
update public.ui_settings
set nav_style = 'top_drawer'
where id = 1;
