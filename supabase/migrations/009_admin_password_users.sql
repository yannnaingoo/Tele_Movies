-- Password-based multi-admin accounts for the Next.js Admin Panel.
-- The legacy Supabase Auth membership table (user_id -> auth.users) is renamed
-- so we can use public.admin_users for username/password credentials.

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'admin_users'
      and column_name = 'user_id'
  ) then
    alter table public.admin_users rename to supabase_admin_users;
  end if;
end $$;

-- Keep RLS helper pointing at the legacy membership table when present.
create or replace function public.is_admin()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if to_regclass('public.supabase_admin_users') is null then
    return false;
  end if;
  return exists(
    select 1 from public.supabase_admin_users where user_id = auth.uid()
  );
end;
$$;

create table if not exists public.admin_users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  password_hash text not null,
  role text not null default 'admin'
    check (role in ('admin', 'superadmin')),
  created_at timestamptz not null default now(),
  constraint admin_users_username_format check (username ~ '^[a-zA-Z0-9_]{3,32}$'),
  constraint admin_users_password_hash_len check (char_length(password_hash) >= 20)
);

create index if not exists admin_users_username_lower_idx
  on public.admin_users (lower(username));

alter table public.admin_users enable row level security;

-- No public/anon access. Admin APIs use the service role (bypasses RLS).
drop policy if exists "service role manages admin_users" on public.admin_users;
-- Explicit deny-by-default for authenticated clients; service role still works.
create policy "no client access to admin_users" on public.admin_users
  for all using (false) with check (false);
