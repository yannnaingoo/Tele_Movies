-- Per-domain Adsterra slots on a shared catalog (one Supabase, many public hosts).
alter table public.ad_slots
  add column if not exists domain text not null default 'default';

update public.ad_slots
set domain = 'default'
where domain is null or btrim(domain) = '';

update public.ad_slots
set domain = lower(regexp_replace(regexp_replace(btrim(domain), '^www\.', '', 'i'), ':\d+$', ''))
where domain is not null and domain <> 'default';

alter table public.ad_slots
  drop constraint if exists ad_slots_domain_check;

alter table public.ad_slots
  add constraint ad_slots_domain_check
    check (
      domain = 'default'
      or domain ~ '^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$'
    );

create index if not exists ad_slots_domain_idx
  on public.ad_slots (domain);

create index if not exists ad_slots_domain_placement_enabled_idx
  on public.ad_slots (domain, placement)
  where enabled = true;

comment on column public.ad_slots.domain is
  'Public hostname this slot belongs to (www/port stripped). Use ''default'' as the shared fallback when a host has no slots.';
