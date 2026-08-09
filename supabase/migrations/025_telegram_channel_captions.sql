-- Per-channel Telegram caption overrides.
alter table public.telegram_channels
  add column if not exists caption_override text;

alter table public.telegram_channels
  add column if not exists caption_style text not null default 'default';

-- Backfill / normalize style values.
update public.telegram_channels
set caption_style = 'default'
where caption_style is null
   or caption_style not in ('default', 'title_override', 'full_override');

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'telegram_channels_caption_style_check'
  ) then
    alter table public.telegram_channels
      add constraint telegram_channels_caption_style_check
      check (caption_style in ('default', 'title_override', 'full_override'));
  end if;
end $$;

comment on column public.telegram_channels.caption_override is
  'Optional Burmese title or full caption text for this channel. Empty = shared title pool / AI.';

comment on column public.telegram_channels.caption_style is
  'default = shared pipeline; title_override = override replaces title line; full_override = override is full caption body.';
