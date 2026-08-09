-- Layout & navigation style for public frontend shells.
alter table public.ui_settings
  add column if not exists layout_style text not null default 'modern_grid',
  add column if not exists nav_style text not null default 'top_bar';

alter table public.ui_settings
  drop constraint if exists ui_settings_layout_style_check;

alter table public.ui_settings
  add constraint ui_settings_layout_style_check check (
    layout_style in ('modern_grid', 'netflix_slider', 'minimal_compact')
  );

alter table public.ui_settings
  drop constraint if exists ui_settings_nav_style_check;

alter table public.ui_settings
  add constraint ui_settings_nav_style_check check (
    nav_style in ('top_bar', 'top_dropdown', 'side_sidebar')
  );

-- Backfill from legacy theme values when present.
update public.ui_settings
set
  layout_style = case theme
    when 'netflix' then 'netflix_slider'
    when 'minimal' then 'minimal_compact'
    else 'modern_grid'
  end,
  nav_style = case theme
    when 'netflix' then 'top_dropdown'
    when 'minimal' then 'side_sidebar'
    else 'top_bar'
  end
where id = 1;
