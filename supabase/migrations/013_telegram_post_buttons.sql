-- Customizable Telegram post inline buttons + settings.
create table if not exists public.telegram_post_buttons (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  url_template text not null,
  is_enabled boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists telegram_post_buttons_sort_idx
  on public.telegram_post_buttons (sort_order asc, created_at asc);

alter table public.telegram_post_buttons enable row level security;

-- Singleton settings row (id must be 1).
create table if not exists public.telegram_post_settings (
  id integer primary key default 1 check (id = 1),
  include_category_buttons boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.telegram_post_settings enable row level security;

insert into public.telegram_post_settings (id, include_category_buttons)
values (1, true)
on conflict (id) do nothing;

-- Seed sensible defaults (safe to re-run).
insert into public.telegram_post_buttons (label, url_template, is_enabled, sort_order)
select v.label, v.url_template, true, v.sort_order
from (
  values
    ('▶️ ယခု ကြည့်ရန်နှိပ်ပါ', '{SITE_URL}/watch/{VIDEO_ID}', 0),
    ('🔍 ဗီဒီယိုများ ရှာဖွေရန်', '{SITE_URL}/videos', 1)
) as v(label, url_template, sort_order)
where not exists (select 1 from public.telegram_post_buttons limit 1);
