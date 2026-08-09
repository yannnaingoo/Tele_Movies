-- Admin activity / audit trail for password-based admin_users.
create table if not exists public.admin_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.admin_users (id) on delete set null,
  action text not null,
  details text,
  created_at timestamptz not null default now()
);

create index if not exists admin_logs_created_at_idx
  on public.admin_logs (created_at desc);

create index if not exists admin_logs_admin_id_idx
  on public.admin_logs (admin_id);

create index if not exists admin_logs_action_idx
  on public.admin_logs (action);

alter table public.admin_logs enable row level security;

-- Service-role only from the Next.js admin APIs (no public policies).
