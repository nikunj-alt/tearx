-- TeaRX vendor operations: collection planning/outcome, private admin
-- notes and routing, production batches, and an admin audit log.
--
-- Planned/actual collection fields live on the collection row because the
-- linked vendor may read their own request. Private admin data (notes,
-- follow-ups, assignee, route, priority, condition, batch link) is kept in
-- separate admin-only tables with RLS enabled, no policies, and no anon or
-- authenticated privileges; only the server-side service role (the TeaRX
-- admin API, after adminGuard) can reach them. Additive and idempotent-ish:
-- safe to re-run, nothing is dropped except the two collection insert
-- policies recreated below with the same conditions plus null checks.

alter table public.tearx_collection_requests
  add column if not exists planned_date date,
  add column if not exists planned_time text,
  add column if not exists actual_quantity numeric(12,3),
  add column if not exists actual_unit text,
  add column if not exists collected_date date;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'tearx_collection_requests_planned_time_len'
      and conrelid = 'public.tearx_collection_requests'::regclass
  ) then
    alter table public.tearx_collection_requests
      add constraint tearx_collection_requests_planned_time_len
      check (char_length(planned_time) <= 80);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'tearx_collection_requests_actual_quantity_range'
      and conrelid = 'public.tearx_collection_requests'::regclass
  ) then
    alter table public.tearx_collection_requests
      add constraint tearx_collection_requests_actual_quantity_range
      check (actual_quantity > 0 and actual_quantity <= 100000);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'tearx_collection_requests_actual_unit_allowed'
      and conrelid = 'public.tearx_collection_requests'::regclass
  ) then
    alter table public.tearx_collection_requests
      add constraint tearx_collection_requests_actual_unit_allowed
      check (actual_unit in ('kg','g','bag','bucket'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'tearx_collection_requests_actual_pair'
      and conrelid = 'public.tearx_collection_requests'::regclass
  ) then
    alter table public.tearx_collection_requests
      add constraint tearx_collection_requests_actual_pair
      check ((actual_quantity is null) = (actual_unit is null));
  end if;
end $$;

-- Recreate the collection insert policies with their existing conditions
-- preserved exactly, plus: a public form or a vendor can never set the
-- admin-managed planned/actual/collected fields on insert. There is still
-- no collection update policy, so only the service role can fill them in.
drop policy if exists tearx_collection_requests_anon_insert on public.tearx_collection_requests;
drop policy if exists tearx_collection_requests_vendor_insert on public.tearx_collection_requests;
create policy tearx_collection_requests_anon_insert on public.tearx_collection_requests
  for insert to anon with check (
    status = 'new' and vendor_account_id is null
    and planned_date is null and planned_time is null
    and actual_quantity is null and actual_unit is null
    and collected_date is null);
create policy tearx_collection_requests_vendor_insert on public.tearx_collection_requests
  for insert to authenticated with check (
    status = 'new' and vendor_account_id = auth.uid()
    and exists (select 1 from public.tearx_vendor_accounts a
                where a.id = auth.uid() and a.approval_status = 'approved')
    and planned_date is null and planned_time is null
    and actual_quantity is null and actual_unit is null
    and collected_date is null);

create index if not exists tearx_collection_requests_planned_idx
  on public.tearx_collection_requests (status, planned_date);

-- Private admin note + follow-up per vendor account / signup / retailer.
-- Deliberately not columns on the vendor-readable accounts table.
create table if not exists public.tearx_vendor_admin_meta (
  entity_type text not null check (entity_type in ('account','signup','retailer')),
  entity_id uuid not null,
  admin_note text check (char_length(admin_note) <= 1000),
  follow_up_date date,
  updated_at timestamptz not null default now(),
  primary key (entity_type, entity_id)
);
create index if not exists tearx_vendor_admin_meta_follow_up_idx
  on public.tearx_vendor_admin_meta (follow_up_date);

create table if not exists public.tearx_production_batches (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (char_length(code) between 2 and 40),
  batch_date date not null,
  status text not null default 'planned'
    check (status in ('planned','in_production','drying','ready','closed')),
  note text check (char_length(note) <= 600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tearx_production_batches_date_idx
  on public.tearx_production_batches (batch_date desc, created_at desc);

-- Private routing per collection. Deliberately not columns on the
-- vendor-readable collection row.
create table if not exists public.tearx_collection_routing (
  collection_id uuid primary key
    references public.tearx_collection_requests(id) on delete cascade,
  assignee text check (char_length(assignee) <= 80),
  route_label text check (char_length(route_label) <= 80),
  priority text not null default 'normal'
    check (priority in ('low','normal','high','urgent')),
  admin_note text check (char_length(admin_note) <= 1000),
  condition_note text check (char_length(condition_note) <= 600),
  batch_id uuid references public.tearx_production_batches(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists tearx_collection_routing_batch_idx
  on public.tearx_collection_routing (batch_id);

-- One row per successful admin vendor write. Summaries are written by the
-- admin API without phone numbers, emails or note bodies.
create table if not exists public.tearx_vendor_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_user_id text not null check (char_length(admin_user_id) between 1 and 120),
  action text not null check (char_length(action) <= 60),
  entity_type text not null check (char_length(entity_type) <= 40),
  entity_id text check (char_length(entity_id) <= 120),
  summary text not null check (char_length(summary) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists tearx_vendor_audit_log_created_idx
  on public.tearx_vendor_audit_log (created_at desc);

-- Admin-only: RLS on, no policies at all, no browser-role privileges.
-- The service role bypasses RLS and is the only role granted access.
alter table public.tearx_vendor_admin_meta enable row level security;
alter table public.tearx_production_batches enable row level security;
alter table public.tearx_collection_routing enable row level security;
alter table public.tearx_vendor_audit_log enable row level security;

revoke all on public.tearx_vendor_admin_meta from anon, authenticated;
revoke all on public.tearx_production_batches from anon, authenticated;
revoke all on public.tearx_collection_routing from anon, authenticated;
revoke all on public.tearx_vendor_audit_log from anon, authenticated;

grant all on public.tearx_vendor_admin_meta to service_role;
grant all on public.tearx_production_batches to service_role;
grant all on public.tearx_collection_routing to service_role;
grant all on public.tearx_vendor_audit_log to service_role;
