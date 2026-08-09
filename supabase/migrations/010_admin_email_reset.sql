-- Add email + password-reset fields to password-based admin_users.
alter table public.admin_users
  add column if not exists email text,
  add column if not exists reset_token text,
  add column if not exists reset_token_expires timestamptz;

-- Backfill placeholder emails for any existing username-only rows so we can enforce NOT NULL / UNIQUE.
update public.admin_users
set email = lower(username) || '@admin.local'
where email is null or btrim(email) = '';

alter table public.admin_users
  alter column email set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'admin_users_email_unique'
      and conrelid = 'public.admin_users'::regclass
  ) then
    alter table public.admin_users
      add constraint admin_users_email_unique unique (email);
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'admin_users_email_format'
      and conrelid = 'public.admin_users'::regclass
  ) then
    alter table public.admin_users
      add constraint admin_users_email_format
      check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$');
  end if;
end $$;

create unique index if not exists admin_users_email_lower_idx
  on public.admin_users (lower(email));

create index if not exists admin_users_reset_token_idx
  on public.admin_users (reset_token)
  where reset_token is not null;
