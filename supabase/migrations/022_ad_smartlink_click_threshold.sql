-- Smartlink player unlock: clicks required before video interaction is unlocked.
alter table public.ad_slots
  add column if not exists click_threshold integer not null default 3;

alter table public.ad_slots
  drop constraint if exists ad_slots_click_threshold_check;

alter table public.ad_slots
  add constraint ad_slots_click_threshold_check
  check (click_threshold >= 1 and click_threshold <= 10);

comment on column public.ad_slots.click_threshold is
  'For smartlink placement: number of overlay clicks that open the smartlink before unlocking the player.';
