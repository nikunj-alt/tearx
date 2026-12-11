-- TeaRX Supabase schema
-- Run this in the Supabase SQL editor (https://supabase.com/dashboard -> SQL Editor -> New query)
-- It creates the users table with a UNIQUE user_id (no two users can share an ID)
-- and the orders table linked to that user.
--
-- RLS note: this file reflects the HARDENED policy state (see the
-- 20261105000000_security_hardening.sql migration). Only the operations the
-- public site legitimately needs are open: product reads, contact inserts, and
-- product-image reads. All writes flow through server-side API routes that use
-- the service_role key, which bypasses RLS.

-- Drop existing tables if re-running (dev only)
-- drop table if exists ecobrew_orders;
-- drop table if exists ecobrew_users;

create table if not exists ecobrew_users (
  user_id text primary key,                 -- the unique login ID; PK guarantees no duplicates
  password text not null,                   -- scrypt-hashed; server-only writes
  name text default '',
  email text default '',
  phone text default '',
  address text default '',
  city text default '',
  state text default '',
  pincode text default '',
  role text not null default 'customer' check (role in ('customer', 'admin')),
  supabase_auth_id uuid,                    -- Supabase Auth id for Google users; unique below
  created_at timestamptz not null default now()
);

-- One Google identity -> exactly one account row (never keyed by email).
create unique index if not exists ecobrew_users_supabase_auth_id_key
  on ecobrew_users (supabase_auth_id)
  where supabase_auth_id is not null;

create index if not exists ecobrew_users_email_lower_idx
  on ecobrew_users (lower(email))
  where email <> '';

create table if not exists ecobrew_orders (
  id text primary key,                      -- e.g. ECB-XXXX-1
  user_id text not null references ecobrew_users(user_id) on delete cascade,
  items jsonb not null,                     -- [{ "slug": "...", "qty": 1 }, ...]
  subtotal numeric not null,
  customer jsonb not null,                  -- name/email/phone/address/city/state/pincode
  created_at timestamptz not null default now()
);

-- Row Level Security: hardened. Users/orders are never publicly readable or
-- writable; only the server (service_role) touches them.
alter table ecobrew_users enable row level security;
alter table ecobrew_orders enable row level security;

-- ---------------------------------------------------------------------------
-- Admin panel migration: DB-backed products, order status/delivery, contacts.
-- (Mirror of the migration applied to the live project via Supabase MCP.)
-- ---------------------------------------------------------------------------

create table if not exists ecobrew_products (
  slug text primary key,
  name text not null,
  category text not null check (category in ('pen-stands', 'stationery', 'furniture', 'decor')),
  price numeric not null check (price > 0),
  short_description text default '',
  description text default '',
  image text default '',
  impact text default '',
  in_stock boolean not null default true,
  featured boolean not null default false,
  related jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

alter table ecobrew_orders add column if not exists status text not null default 'pending';
alter table ecobrew_orders add column if not exists delivery_date timestamptz;
alter table ecobrew_orders add column if not exists idempotency_key text;

-- Checkout dedupe: one order per (user, idempotency key).
create unique index if not exists ecobrew_orders_user_idempotency_key
  on ecobrew_orders (user_id, idempotency_key)
  where idempotency_key is not null;

create table if not exists ecobrew_contacts (
  id uuid primary key default gen_random_uuid(),
  user_id text references ecobrew_users(user_id) on delete cascade,
  name text default '' check (char_length(name) <= 120),
  email text default '' check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$'),
  message text default '' check (char_length(message) <= 4000),
  reply text default '',
  replied_at timestamptz,
  created_at timestamptz not null default now()
);

alter table ecobrew_products enable row level security;
alter table ecobrew_contacts enable row level security;
alter table ecobrew_orders enable row level security;

-- Public reads/inserts the site still needs (hardened set):
-- - products: public SELECT (catalog pages + realtime)
-- - contacts: public INSERT (contact form), no public read
-- - orders/users: no public access at all (server/service_role only)

drop policy if exists "ecobrew_products_public_read" on ecobrew_products;
create policy "ecobrew_products_public_read" on ecobrew_products
  for select using (true);

drop policy if exists "ecobrew_contacts_public_insert" on ecobrew_contacts;
create policy "ecobrew_contacts_public_insert" on ecobrew_contacts
  for insert with check (true);

-- ---------------------------------------------------------------------------
-- Live admin storage & realtime (applied to the live project as migration
-- "admin_product_images_and_realtime"; mirrored here for fresh projects).
-- ---------------------------------------------------------------------------

-- Public bucket for admin-uploaded product images (5 MB, image types only).
-- SVG is deliberately NOT allowed (stored-XSS vector).
insert into storage.buckets (id, name, file_size_limit, allowed_mime_types, public)
values ('product-images', 'product-images', 5242880,
        array['image/png','image/jpeg','image/webp','image/gif'], true)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Product images: public read limited to the product-images bucket; writes are
-- server-only (service_role bypasses RLS).
drop policy if exists "ecobrew_product_images_public_read" on storage.objects;
create policy "ecobrew_product_images_public_read" on storage.objects
  for select using (bucket_id = 'product-images');

-- Realtime: push product/order changes to connected clients.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ecobrew_products'
  ) then
    alter publication supabase_realtime add table public.ecobrew_products;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ecobrew_orders'
  ) then
    alter publication supabase_realtime add table public.ecobrew_orders;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Admin roles + shared rate limiting (mirrors
-- 20261204000000_tearx_admin_roles.sql and 20261210000000_security_fixes.sql
-- so a fresh project matches the migrated live database).
-- ---------------------------------------------------------------------------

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


-- COD payment method, deck-story prices (₹25–₹50), reviews
-- (mirror of 20261211000000_cod_prices_reviews.sql).
alter table public.ecobrew_orders
  add column if not exists payment_method text
  check (payment_method in ('cod', 'card'));

create table if not exists public.ecobrew_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.ecobrew_users(user_id) on delete cascade,
  product_slug text,
  rating integer not null check (rating between 1 and 5),
  body text not null check (char_length(body) between 3 and 1000),
  approved boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.ecobrew_reviews enable row level security;
drop policy if exists "ecobrew_reviews_public_read" on public.ecobrew_reviews;
create policy "ecobrew_reviews_public_read" on public.ecobrew_reviews
  for select using (approved = true);

-- Editable site content / store settings
-- (mirror of 20261211020000_site_content.sql; service_role only).
create table if not exists public.site_content (
  key text primary key check (key ~ '^[a-z0-9_]{1,64}$'),
  value text not null check (char_length(value) <= 8000),
  updated_at timestamptz not null default now()
);
alter table public.site_content enable row level security;
insert into public.site_content (key, value) values
  ('cod_enabled', 'true'),
  ('store_name', 'TeaRX')
on conflict (key) do nothing;

-- Phase 2 store rules (mirror of 20261211030000_admin_phase2.sql).
-- Phase 2 store rules: tracked stock counts + shipping/payment settings.
--
-- stock_count null = untracked (the in_stock flag alone decides, exactly as
-- before); a number is units on hand, kept in sync with in_stock by the app
-- and the RPCs below. Checkout decrements through tearx_decrement_stock
-- (row locks, all-or-nothing) and restocks through tearx_restock_stock if
-- the order insert then fails. Both are service_role only: the browser can
-- never move stock. Order totals need no schema change: ecobrew_orders
-- .subtotal stays the total charged and the merchandise/shipping breakdown
-- rides in the customer JSON.

alter table public.ecobrew_products
  add column if not exists stock_count integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'ecobrew_products_stock_count_nonneg'
      and conrelid = 'public.ecobrew_products'::regclass
  ) then
    alter table public.ecobrew_products
      add constraint ecobrew_products_stock_count_nonneg
      check (stock_count is null or stock_count >= 0);
  end if;
end $$;

-- Validate + merge a checkout items payload ([{"slug": "...", "qty": 1}]),
-- in slug order so concurrent checkouts lock rows in the same order and
-- cannot deadlock. Raises on anything malformed.
create or replace function public.tearx_stock_items(p_items jsonb)
returns table (slug text, qty integer)
language plpgsql
stable
set search_path = public
as $$
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100
     or exists (
       select 1 from jsonb_array_elements(p_items) e
       where coalesce(e->>'slug', '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
          or coalesce(e->>'qty', '') !~ '^[0-9]{1,7}$'
          or (e->>'qty')::integer < 1
          or (e->>'qty')::integer > 1000000
     ) then
    raise exception 'invalid stock items' using errcode = '22023';
  end if;
  return query
    select e->>'slug', sum((e->>'qty')::integer)::integer
    from jsonb_array_elements(p_items) e
    group by e->>'slug'
    order by e->>'slug';
end;
$$;

-- All-or-nothing decrement. Every row is locked and checked first (missing,
-- paused/out, or a tracked count below the quantity all fail with no writes);
-- only then are tracked counts reduced and in_stock re-synced. Untracked
-- products are checked but never counted. Returns
-- {"ok": true} or {"ok": false, "slug": ..., "available": n}.
create or replace function public.tearx_decrement_stock(p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v public.ecobrew_products%rowtype;
  v_slugs text[] := '{}';
  v_qtys integer[] := '{}';
begin
  for r in select * from public.tearx_stock_items(p_items) loop
    select * into v from public.ecobrew_products where slug = r.slug for update;
    if not found or not v.in_stock
       or (v.stock_count is not null and v.stock_count < r.qty) then
      return jsonb_build_object(
        'ok', false, 'slug', r.slug, 'available', coalesce(v.stock_count, 0));
    end if;
    v_slugs := array_append(v_slugs, r.slug);
    v_qtys := array_append(v_qtys, r.qty);
  end loop;
  update public.ecobrew_products p
  set stock_count = p.stock_count - w.qty,
      in_stock = (p.stock_count - w.qty) > 0
  from unnest(v_slugs, v_qtys) as w(slug, qty)
  where p.slug = w.slug and p.stock_count is not null;
  return jsonb_build_object('ok', true);
end;
$$;

-- Give units back after a failed order insert. Tracked rows only; a product
-- deleted or untracked in the meantime is skipped. Decremented rows were in
-- stock, so restocked rows are in stock again.
create or replace function public.tearx_restock_stock(p_items jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  -- Slug order, same as the decrement, so locks can never deadlock.
  for r in select * from public.tearx_stock_items(p_items) loop
    update public.ecobrew_products
    set stock_count = stock_count + r.qty,
        in_stock = true
    where slug = r.slug and stock_count is not null;
  end loop;
end;
$$;

revoke all on function public.tearx_stock_items(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.tearx_decrement_stock(jsonb) from public, anon, authenticated;
revoke all on function public.tearx_restock_stock(jsonb) from public, anon, authenticated;
grant execute on function public.tearx_decrement_stock(jsonb) to service_role;
grant execute on function public.tearx_restock_stock(jsonb) to service_role;

-- Rule defaults, seeded explicitly (the app also falls back to these):
-- card on, shipping free, no free-shipping threshold, low stock at 5.
insert into public.site_content (key, value) values
  ('card_enabled', 'true'),
  ('shipping_fee_inr', '0'),
  ('free_shipping_threshold_inr', '0'),
  ('low_stock_threshold', '5')
on conflict (key) do nothing;
