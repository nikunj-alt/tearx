-- TeaRX security fixes migration (2026-12-10 review)
--
-- Run this in the Supabase SQL editor for the ECOBREW project. It is
-- idempotent and safe to re-run. The app code deployed alongside it works
-- before this runs (rate limiting falls back to in-memory, checkout skips
-- dedupe), but these protections only become durable once it has run:
--
--   1. Identity: role + supabase_auth_id columns (if the admin-roles
--      migration was never applied) with a unique index on
--      supabase_auth_id, so one Google identity maps to exactly one
--      ecobrew_users row. Plus is_admin() and the role-protection trigger.
--   2. Checkout idempotency: ecobrew_orders.idempotency_key with a unique
--      (user_id, idempotency_key) index.
--   3. Shared rate limiting: ecobrew_rate_limits table + RPCs used by
--      src/lib/server/rate-limit.ts (service_role only).
--   4. Validation backstops: check constraints on contacts (lengths,
--      email shape) and products (price > 0, category allowlist). Added
--      NOT VALID so pre-existing rows cannot block the migration; new and
--      updated rows are still enforced.

-- ---------------------------------------------------------------------------
-- 1. Identity / admin roles (mirrors 20261204000000_tearx_admin_roles.sql)
-- ---------------------------------------------------------------------------

alter table public.ecobrew_users
  add column if not exists role text not null default 'customer'
  check (role in ('customer', 'admin'));

alter table public.ecobrew_users
  add column if not exists supabase_auth_id uuid;

create unique index if not exists ecobrew_users_supabase_auth_id_key
  on public.ecobrew_users (supabase_auth_id)
  where supabase_auth_id is not null;

create index if not exists ecobrew_users_email_lower_idx
  on public.ecobrew_users (lower(email))
  where email <> '';

create or replace function public.is_admin(p_uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.ecobrew_users
    where supabase_auth_id = p_uid and role = 'admin'
  );
$$;

grant execute on function public.is_admin(uuid) to anon, authenticated, service_role;

create or replace function public.protect_tearx_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role
     and auth.uid() is not null
     and not public.is_admin(auth.uid()) then
    new.role := old.role;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_ecobrew_users_protect_role on public.ecobrew_users;
create trigger trg_ecobrew_users_protect_role
  before update on public.ecobrew_users
  for each row execute function public.protect_tearx_role();

-- ---------------------------------------------------------------------------
-- 2. Checkout idempotency
-- ---------------------------------------------------------------------------

alter table public.ecobrew_orders
  add column if not exists idempotency_key text;

create unique index if not exists ecobrew_orders_user_idempotency_key
  on public.ecobrew_orders (user_id, idempotency_key)
  where idempotency_key is not null;

-- ---------------------------------------------------------------------------
-- 3. Shared rate limiting (service_role only; RLS on, no public policies)
-- ---------------------------------------------------------------------------

create table if not exists public.ecobrew_rate_limits (
  key text primary key,
  failures integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.ecobrew_rate_limits enable row level security;

create or replace function public.tearx_rate_limit_check(p_key text)
returns table (locked boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_locked_until timestamptz;
begin
  select locked_until into v_locked_until
  from public.ecobrew_rate_limits where key = p_key;
  if v_locked_until is not null and v_locked_until > now() then
    return query select true,
      ceil(extract(epoch from (v_locked_until - now())))::integer;
  else
    return query select false, 0;
  end if;
end;
$$;

create or replace function public.tearx_rate_limit_record(
  p_key text,
  p_max_failures integer default 5,
  p_lockout_seconds integer default 600
)
returns table (locked boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_failures integer;
  v_locked_until timestamptz;
begin
  insert into public.ecobrew_rate_limits (key, failures, locked_until, updated_at)
  values (p_key, 1, null, now())
  on conflict (key) do update set
    failures = case
      when ecobrew_rate_limits.locked_until is not null
           and ecobrew_rate_limits.locked_until > now()
        then ecobrew_rate_limits.failures
      when ecobrew_rate_limits.failures >= p_max_failures then 1
      else ecobrew_rate_limits.failures + 1
    end,
    updated_at = now()
  returning failures, locked_until into v_failures, v_locked_until;

  if (v_locked_until is null or v_locked_until <= now())
     and v_failures >= p_max_failures then
    v_locked_until := now() + make_interval(
      secs => least(
        p_lockout_seconds * power(2, v_failures - p_max_failures),
        3600
      )::integer
    );
    update public.ecobrew_rate_limits
    set locked_until = v_locked_until, updated_at = now()
    where key = p_key;
  end if;

  if v_locked_until is not null and v_locked_until > now() then
    return query select true,
      ceil(extract(epoch from (v_locked_until - now())))::integer;
  else
    return query select false, 0;
  end if;
end;
$$;

create or replace function public.tearx_rate_limit_reset(p_key text)
returns table (locked boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.ecobrew_rate_limits where key = p_key;
  return query select false, 0;
end;
$$;

revoke all on function public.tearx_rate_limit_check(text) from public, anon, authenticated;
revoke all on function public.tearx_rate_limit_record(text, integer, integer) from public, anon, authenticated;
revoke all on function public.tearx_rate_limit_reset(text) from public, anon, authenticated;
grant execute on function public.tearx_rate_limit_check(text) to service_role;
grant execute on function public.tearx_rate_limit_record(text, integer, integer) to service_role;
grant execute on function public.tearx_rate_limit_reset(text) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Validation backstops (NOT VALID: enforce new writes, never block on
--    legacy rows). Run `alter table ... validate constraint ...` later if
--    you want existing rows checked too.
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ecobrew_contacts_lengths') then
    alter table public.ecobrew_contacts
      add constraint ecobrew_contacts_lengths
      check (char_length(name) <= 120 and char_length(message) <= 4000)
      not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ecobrew_contacts_email_shape') then
    alter table public.ecobrew_contacts
      add constraint ecobrew_contacts_email_shape
      check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$')
      not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ecobrew_products_price_positive') then
    alter table public.ecobrew_products
      add constraint ecobrew_products_price_positive
      check (price > 0)
      not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ecobrew_products_category_allowlist') then
    alter table public.ecobrew_products
      add constraint ecobrew_products_category_allowlist
      check (category in ('pen-stands', 'stationery', 'furniture', 'decor'))
      not valid;
  end if;
end $$;
