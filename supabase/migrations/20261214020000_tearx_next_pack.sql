-- TeaRX next pack: vendor email alerts (dedupe log), private collection
-- proof photos, vendor QR cards, public batch traceability tokens, batch
-- outputs + store stock movements, shop orders, admin analytics and vendor
-- totals. Additive and idempotent: safe to re-run, no existing row is
-- changed except production batches gaining a random public token (public
-- pages stay OFF by default) and the admin-meta entity allowlist widening
-- to shop orders.
--
-- Access model, same as the rest of TeaRX Vendors:
--   * Service-role-only tables/RPCs are reached only by the main site's
--     server after adminGuard. The vendors site has no service role.
--   * A signed-in vendor can read only their own QR card, their own linked
--     collection proof metadata/objects, their own totals, and can ask for
--     their own QR card. No client writes any of these tables directly.
--   * Shop orders arrive only through tearx_shop_order_submit, which prices
--     every line from ecobrew_products at submit time and never moves stock.
--   * Stock moves only inside tearx_batch_apply_stock and
--     tearx_shop_order_transition: row locks, all-or-nothing, one movement
--     row per real change, retries are no-ops.

-- ---------------------------------------------------------------- helpers
-- Whole grams for a recorded actual, exactly like the coins RPCs; bags and
-- buckets have no honest fixed weight, so they return null.
create or replace function public.tearx_collection_grams(p_qty numeric, p_unit text)
returns bigint language sql immutable set search_path = public as $$
  select case
    when p_qty is null or p_qty <= 0 then null
    when p_unit = 'kg' then round(p_qty * 1000)::bigint
    when p_unit = 'g' then round(p_qty)::bigint
    else null end
$$;
revoke all on function public.tearx_collection_grams(numeric, text) from public, anon, authenticated;
grant execute on function public.tearx_collection_grams(numeric, text) to service_role;

-- ----------------------------------------------------------- email alerts
-- One row per alert the main server tried to send. The dedupe key is the
-- identity of the event (approval, one planned pickup time, one ledger
-- credit, one redemption status), so a retry can never email twice; only a
-- failed row can be claimed again. No address, subject or body is stored.
create table if not exists public.tearx_email_alerts (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique check (char_length(dedupe_key) between 3 and 300),
  vendor_account_id uuid not null references public.tearx_vendor_accounts(id) on delete cascade,
  kind text not null check (kind in ('approved','pickup_planned','coins_credited','redemption_update')),
  entity_type text not null check (char_length(entity_type) between 1 and 40),
  entity_id text check (char_length(entity_id) <= 160),
  status text not null default 'sending' check (status in ('sending','sent','failed')),
  attempts integer not null default 1 check (attempts >= 1),
  last_error_code text check (char_length(last_error_code) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists tearx_email_alerts_vendor_idx
  on public.tearx_email_alerts (vendor_account_id, created_at desc);
alter table public.tearx_email_alerts enable row level security;
revoke all on public.tearx_email_alerts from anon, authenticated;
grant all on public.tearx_email_alerts to service_role;

-- Claim one alert for sending. Returns the row id when this caller may send
-- (a brand-new event, or a previously failed one), and null when the event
-- was already sent or another send is in flight.
create or replace function public.tearx_email_claim(
  p_dedupe_key text, p_vendor_account_id uuid, p_kind text,
  p_entity_type text, p_entity_id text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  insert into public.tearx_email_alerts
    (dedupe_key, vendor_account_id, kind, entity_type, entity_id)
  values (p_dedupe_key, p_vendor_account_id, p_kind, p_entity_type, p_entity_id)
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  if v_id is not null then return v_id; end if;
  update public.tearx_email_alerts
     set status = 'sending', attempts = attempts + 1, updated_at = now()
   where dedupe_key = p_dedupe_key and status = 'failed'
  returning id into v_id;
  return v_id; -- null when already sent or still sending
end;
$$;

-- ------------------------------------------------- collection proof photos
-- Private bucket: evidence an admin uploads, never public, never a product
-- image. 5 MiB, JPEG/PNG/WebP only (the main server also sniffs magic bytes
-- and names the object itself: {collection_id}/{photo_id}.ext).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tearx-collection-proofs', 'tearx-collection-proofs', false, 5242880,
        array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg','image/png','image/webp'];

create table if not exists public.tearx_collection_photos (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid not null references public.tearx_collection_requests(id) on delete cascade,
  storage_path text not null unique check (char_length(storage_path) between 3 and 300),
  content_type text not null check (content_type in ('image/jpeg','image/png','image/webp')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 5242880),
  caption text check (char_length(caption) <= 300),
  uploaded_by text not null check (char_length(uploaded_by) between 1 and 120),
  created_at timestamptz not null default now()
);
create index if not exists tearx_collection_photos_collection_idx
  on public.tearx_collection_photos (collection_id, created_at desc);
alter table public.tearx_collection_photos enable row level security;
revoke all on public.tearx_collection_photos from anon, authenticated;
grant select on public.tearx_collection_photos to authenticated;
grant all on public.tearx_collection_photos to service_role;

-- The linked vendor may see proof for their own collection, nobody else's,
-- and no client can insert, update or delete metadata or objects.
drop policy if exists tearx_collection_photos_own_select on public.tearx_collection_photos;
create policy tearx_collection_photos_own_select
  on public.tearx_collection_photos for select to authenticated
  using (exists (
    select 1 from public.tearx_collection_requests c
    where c.id = collection_id and c.vendor_account_id = auth.uid()));

drop policy if exists tearx_collection_proofs_own_select on storage.objects;
create policy tearx_collection_proofs_own_select
  on storage.objects for select to authenticated
  using (bucket_id = 'tearx-collection-proofs' and exists (
    select 1 from public.tearx_collection_photos p
    join public.tearx_collection_requests c on c.id = p.collection_id
    where p.storage_path = name and c.vendor_account_id = auth.uid()));

-- ------------------------------------------------------------ vendor QR
-- One card per vendor account. The token is the only thing a printed QR
-- carries; the public page behind it shows a safe minimum and a revoked
-- card resolves to nothing.
create table if not exists public.tearx_vendor_qr_cards (
  vendor_account_id uuid primary key references public.tearx_vendor_accounts(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  issued_at timestamptz not null default now(),
  revoked_at timestamptz
);
alter table public.tearx_vendor_qr_cards enable row level security;
revoke all on public.tearx_vendor_qr_cards from anon, authenticated;
grant select on public.tearx_vendor_qr_cards to authenticated;
grant all on public.tearx_vendor_qr_cards to service_role;
drop policy if exists tearx_vendor_qr_cards_own_select on public.tearx_vendor_qr_cards;
create policy tearx_vendor_qr_cards_own_select
  on public.tearx_vendor_qr_cards for select to authenticated
  using (vendor_account_id = auth.uid());

-- Approved caller only: create their card on first ask, return it after.
-- A revoked card is reported revoked, never silently reissued — only an
-- admin can issue a fresh token.
create or replace function public.tearx_vendor_qr_card()
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v public.tearx_vendor_qr_cards%rowtype;
begin
  if v_uid is null or not exists (
    select 1 from public.tearx_vendor_accounts a
    where a.id = v_uid and a.approval_status = 'approved') then
    raise exception 'not_approved' using errcode = '42501';
  end if;
  insert into public.tearx_vendor_qr_cards (vendor_account_id) values (v_uid)
  on conflict (vendor_account_id) do nothing;
  select * into v from public.tearx_vendor_qr_cards where vendor_account_id = v_uid;
  if v.revoked_at is not null then
    return jsonb_build_object('vendor_account_id', v_uid, 'token', null,
      'url', null, 'public_url', null, 'issued_at', v.issued_at,
      'revoked_at', v.revoked_at, 'revoked', true);
  end if;
  return jsonb_build_object('vendor_account_id', v_uid, 'token', v.token,
    'url', 'https://tearx.vercel.app/v/' || v.token,
    'public_url', 'https://tearx.vercel.app/v/' || v.token,
    'issued_at', v.issued_at, 'revoked_at', null, 'revoked', false);
end;
$$;

-- Caller's own real collected totals. kg/g become grams; bags and buckets
-- are counted in their own units, never converted. Dates are the recorded
-- collected dates only.
create or replace function public.tearx_vendor_totals()
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v jsonb;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select jsonb_build_object(
    'vendor_account_id', v_uid,
    'collected_count', count(*),
    'grams', coalesce(sum(public.tearx_collection_grams(actual_quantity, actual_unit)), 0),
    'kg', coalesce(sum(public.tearx_collection_grams(actual_quantity, actual_unit)), 0) / 1000.0,
    'bags', coalesce(sum(actual_quantity) filter (where actual_unit = 'bag'), 0),
    'buckets', coalesce(sum(actual_quantity) filter (where actual_unit = 'bucket'), 0),
    'first_collected_date', min(collected_date),
    'latest_collected_date', max(collected_date),
    'first_collected', min(collected_date),
    'latest_collected', max(collected_date))
  into v
  from public.tearx_collection_requests
  where vendor_account_id = v_uid and status = 'collected';
  return v;
end;
$$;

-- ------------------------------------------------- batches, outputs, stock
alter table public.tearx_production_batches
  add column if not exists public_token uuid,
  add column if not exists public_enabled boolean not null default false;
update public.tearx_production_batches set public_token = gen_random_uuid()
  where public_token is null;
alter table public.tearx_production_batches
  alter column public_token set default gen_random_uuid(),
  alter column public_token set not null;
create unique index if not exists tearx_production_batches_public_token_key
  on public.tearx_production_batches (public_token);

create table if not exists public.tearx_batch_outputs (
  batch_id uuid not null references public.tearx_production_batches(id) on delete cascade,
  product_slug text not null references public.ecobrew_products(slug),
  planned_qty integer not null default 0 check (planned_qty >= 0 and planned_qty <= 1000000),
  ready_qty integer not null default 0 check (ready_qty >= 0 and ready_qty <= 1000000),
  damaged_qty integer not null default 0 check (damaged_qty >= 0 and damaged_qty <= 1000000),
  applied_qty integer not null default 0 check (applied_qty >= 0),
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (batch_id, product_slug),
  check (applied_qty <= ready_qty)
);
alter table public.tearx_batch_outputs enable row level security;
revoke all on public.tearx_batch_outputs from anon, authenticated;
grant all on public.tearx_batch_outputs to service_role;

-- Every tracked store-count change this pack makes, with before/after.
-- Untracked products get no movement row: there is no count to move.
create table if not exists public.tearx_stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_slug text not null references public.ecobrew_products(slug),
  delta integer not null check (delta <> 0),
  reason text not null check (reason in
    ('batch_apply','shop_order_approved','shop_order_cancelled_restore')),
  batch_id uuid references public.tearx_production_batches(id) on delete set null,
  shop_order_id uuid,
  stock_before integer not null check (stock_before >= 0),
  stock_after integer not null check (stock_after >= 0),
  idempotency_key text not null unique check (char_length(idempotency_key) between 3 and 300),
  created_by text not null check (char_length(created_by) between 1 and 120),
  created_at timestamptz not null default now()
);
create index if not exists tearx_stock_movements_product_idx
  on public.tearx_stock_movements (product_slug, created_at desc);
alter table public.tearx_stock_movements enable row level security;
revoke all on public.tearx_stock_movements from anon, authenticated;
grant all on public.tearx_stock_movements to service_role;

-- Apply a batch's unapplied ready units (ready - applied) to the store.
-- All-or-nothing under row locks: an untracked product refuses the whole
-- apply unless its slug is explicitly listed to initialize, in which case
-- its store count starts at exactly the units applied now. A retry with
-- nothing unapplied is a no-op. Applying units marks the product in stock.
create or replace function public.tearx_batch_apply_stock(
  p_batch_id uuid, p_admin text, p_initialize_slugs text[] default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_batch public.tearx_production_batches%rowtype;
  r record; v_applied jsonb := '[]'::jsonb; v_units integer := 0;
begin
  if coalesce(btrim(p_admin), '') = '' then
    raise exception 'invalid_admin' using errcode = '22023'; end if;
  select * into v_batch from public.tearx_production_batches
    where id = p_batch_id for update;
  if not found then raise exception 'batch_not_found' using errcode = 'P0002'; end if;
  -- Lock outputs and products in slug order (the order checkout locks in).
  perform 1 from public.tearx_batch_outputs
    where batch_id = p_batch_id order by product_slug for update;
  perform 1 from public.ecobrew_products p
    where p.slug in (select product_slug from public.tearx_batch_outputs
                     where batch_id = p_batch_id)
    order by p.slug for update;
  if exists (
    select 1 from public.tearx_batch_outputs o
    join public.ecobrew_products p on p.slug = o.product_slug
    where o.batch_id = p_batch_id and o.ready_qty > o.applied_qty
      and p.stock_count is null
      and not (o.product_slug = any (coalesce(p_initialize_slugs, '{}')))) then
    raise exception 'untracked_stock' using errcode = '23514';
  end if;
  for r in
    select o.product_slug, o.ready_qty, o.applied_qty,
           (o.ready_qty - o.applied_qty) as delta, p.stock_count
    from public.tearx_batch_outputs o
    join public.ecobrew_products p on p.slug = o.product_slug
    where o.batch_id = p_batch_id and o.ready_qty > o.applied_qty
    order by o.product_slug
  loop
    insert into public.tearx_stock_movements
      (product_slug, delta, reason, batch_id, stock_before, stock_after,
       idempotency_key, created_by)
    values (r.product_slug, r.delta, 'batch_apply', p_batch_id,
      coalesce(r.stock_count, 0), coalesce(r.stock_count, 0) + r.delta,
      'batch:' || p_batch_id || ':' || r.product_slug || ':'
        || r.applied_qty || '->' || r.ready_qty,
      left(p_admin, 120))
    on conflict (idempotency_key) do nothing;
    if not found then continue; end if; -- already moved; never twice
    update public.ecobrew_products
       set stock_count = coalesce(stock_count, 0) + r.delta, in_stock = true
     where slug = r.product_slug;
    update public.tearx_batch_outputs
       set applied_qty = ready_qty, updated_at = now()
     where batch_id = p_batch_id and product_slug = r.product_slug;
    v_units := v_units + r.delta;
    v_applied := v_applied || jsonb_build_object(
      'slug', r.product_slug, 'units', r.delta,
      'stock_before', r.stock_count,
      'stock_after', coalesce(r.stock_count, 0) + r.delta,
      'initialized', r.stock_count is null);
  end loop;
  if v_units > 0 then
    insert into public.tearx_vendor_audit_log
      (admin_user_id, action, entity_type, entity_id, summary)
    values (left(p_admin, 120), 'batch:apply-stock', 'batch', p_batch_id::text,
      left('Batch ' || v_batch.code || ': ' || v_units
           || ' ready unit(s) applied to store stock.', 300));
  end if;
  return jsonb_build_object('batch_id', p_batch_id, 'applied', v_applied,
    'units', v_units, 'noop', v_units = 0);
end;
$$;

-- -------------------------------------------------------------- shop orders
create table if not exists public.tearx_shop_orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique check (char_length(reference) between 6 and 32),
  idempotency_key uuid not null unique,
  full_name text not null check (char_length(full_name) between 2 and 100),
  business_name text not null check (char_length(business_name) between 2 and 140),
  business_type text not null check (char_length(business_type) between 2 and 80),
  phone text not null check (char_length(phone) between 7 and 20),
  email text check (char_length(email) <= 160),
  area text not null check (char_length(area) between 2 and 160),
  notes text check (char_length(notes) <= 600),
  status text not null default 'new' check (status in
    ('new','reviewing','approved','in_production','ready','fulfilled','cancelled')),
  total_inr numeric(12,2) not null check (total_inr >= 0),
  stock_decremented_at timestamptz,
  stock_restored_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tearx_shop_orders_status_idx
  on public.tearx_shop_orders (status, created_at desc);
create table if not exists public.tearx_shop_order_items (
  shop_order_id uuid not null references public.tearx_shop_orders(id) on delete cascade,
  product_slug text not null references public.ecobrew_products(slug),
  product_name_snapshot text not null check (char_length(product_name_snapshot) <= 200),
  unit_price_inr numeric(12,2) not null check (unit_price_inr > 0),
  quantity integer not null check (quantity between 1 and 500),
  primary key (shop_order_id, product_slug)
);
alter table public.tearx_shop_orders enable row level security;
alter table public.tearx_shop_order_items enable row level security;
revoke all on public.tearx_shop_orders from anon, authenticated;
revoke all on public.tearx_shop_order_items from anon, authenticated;
grant all on public.tearx_shop_orders to service_role;
grant all on public.tearx_shop_order_items to service_role;

do $$ begin
  if not exists (select 1 from pg_constraint
    where conname = 'tearx_stock_movements_shop_order_fkey'
      and conrelid = 'public.tearx_stock_movements'::regclass) then
    alter table public.tearx_stock_movements
      add constraint tearx_stock_movements_shop_order_fkey
      foreign key (shop_order_id) references public.tearx_shop_orders(id)
      on delete set null;
  end if;
end $$;

-- Shop orders join the private admin note / follow-up table.
alter table public.tearx_vendor_admin_meta
  drop constraint if exists tearx_vendor_admin_meta_entity_type_check;
alter table public.tearx_vendor_admin_meta
  add constraint tearx_vendor_admin_meta_entity_type_check
  check (entity_type in ('account','signup','retailer','shop_order'));

-- One shop order as the submitter may see it: their reference, status,
-- snapshot lines and total. Never anyone else's row, never admin data.
create or replace function public.tearx_shop_order_json(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', o.id, 'reference', o.reference, 'status', o.status,
    'total_inr', o.total_inr, 'total', o.total_inr, 'created_at', o.created_at,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'product_slug', i.product_slug, 'slug', i.product_slug,
        'product_name', i.product_name_snapshot, 'name', i.product_name_snapshot,
        'unit_price_inr', i.unit_price_inr, 'unit_price', i.unit_price_inr,
        'quantity', i.quantity, 'qty', i.quantity) order by i.product_slug)
      from public.tearx_shop_order_items i where i.shop_order_id = o.id), '[]'::jsonb))
  from public.tearx_shop_orders o where o.id = p_id
$$;
revoke all on function public.tearx_shop_order_json(uuid) from public, anon, authenticated;
grant execute on function public.tearx_shop_order_json(uuid) to service_role;

-- Public shop-order submit (anon or signed in). Field aliases are accepted
-- (full_name/fullName, product_slug/slug, quantity/qty, ...) so the vendors
-- form and this RPC cannot drift apart on spelling. Prices and names are
-- read from ecobrew_products here — a client-sent price is never looked at.
-- The idempotency key makes a retried submit return the same order. No
-- stock moves and nothing is promised: an admin reviews every order.
create or replace function public.tearx_shop_order_submit(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_key uuid; v_existing uuid; v_id uuid; v_ref text; v_total numeric;
  v_full text; v_biz text; v_type text; v_phone text; v_email text;
  v_area text; v_notes text; v_items jsonb; v_try integer := 0;
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'invalid_payload' using errcode = '22023'; end if;
  begin
    v_key := nullif(btrim(coalesce(p_payload->>'idempotency_key',
                                   p_payload->>'idempotencyKey', '')), '')::uuid;
  exception when others then
    raise exception 'invalid_idempotency_key' using errcode = '22023';
  end;
  v_key := coalesce(v_key, gen_random_uuid());
  select id into v_existing from public.tearx_shop_orders
    where idempotency_key = v_key;
  if v_existing is not null then
    return public.tearx_shop_order_json(v_existing)
           || jsonb_build_object('duplicate', true);
  end if;
  v_full  := btrim(coalesce(p_payload->>'full_name', p_payload->>'fullName', p_payload->>'name', ''));
  v_biz   := btrim(coalesce(p_payload->>'business_name', p_payload->>'businessName', ''));
  v_type  := btrim(coalesce(p_payload->>'business_type', p_payload->>'businessType', ''));
  v_phone := btrim(coalesce(p_payload->>'phone', ''));
  v_email := nullif(btrim(coalesce(p_payload->>'email', '')), '');
  v_area  := btrim(coalesce(p_payload->>'area', ''));
  v_notes := nullif(btrim(coalesce(p_payload->>'notes', p_payload->>'note',
                                   p_payload->>'interest', '')), '');
  v_items := p_payload->'items';
  if char_length(v_full) not between 2 and 100
     or char_length(v_biz) not between 2 and 140
     or char_length(v_type) not between 2 and 80
     or char_length(v_phone) not between 7 and 20
     or char_length(v_area) not between 2 and 160
     or char_length(coalesce(v_email, '')) > 160
     or (v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$')
     or char_length(coalesce(v_notes, '')) > 600
     or v_items is null or jsonb_typeof(v_items) <> 'array'
     or jsonb_array_length(v_items) = 0 or jsonb_array_length(v_items) > 50 then
    raise exception 'invalid_payload' using errcode = '22023';
  end if;
  -- Merge duplicate slugs, then every line must be a real product, 1-500.
  drop table if exists _tearx_shop_lines;
  create temp table _tearx_shop_lines on commit drop as
    select coalesce(e->>'product_slug', e->>'slug') as slug,
           sum(case when coalesce(e->>'quantity', e->>'qty', '') ~ '^[0-9]{1,6}$'
                    then coalesce(e->>'quantity', e->>'qty')::integer else 0 end) as qty,
           bool_and(case when coalesce(e->>'quantity', e->>'qty', '') ~ '^[0-9]{1,6}$'
                         then coalesce(e->>'quantity', e->>'qty')::integer between 1 and 500
                         else false end) as valid
    from jsonb_array_elements(v_items) e
    group by 1;
  if exists (select 1 from _tearx_shop_lines
             where slug is null or not valid or qty < 1 or qty > 500)
     or exists (select 1 from _tearx_shop_lines l
                left join public.ecobrew_products p on p.slug = l.slug
                where p.slug is null) then
    raise exception 'invalid_items' using errcode = '22023';
  end if;
  select coalesce(sum(p.price * l.qty), 0) into v_total
    from _tearx_shop_lines l join public.ecobrew_products p on p.slug = l.slug;
  loop
    v_try := v_try + 1;
    v_ref := 'TXS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    begin
      insert into public.tearx_shop_orders
        (reference, idempotency_key, full_name, business_name, business_type,
         phone, email, area, notes, total_inr)
      values (v_ref, v_key, v_full, v_biz, v_type, v_phone, v_email, v_area,
              v_notes, v_total)
      returning id into v_id;
      exit;
    exception when unique_violation then
      -- A concurrent retry with our key wins; a reference clash just retries.
      select id into v_existing from public.tearx_shop_orders
        where idempotency_key = v_key;
      if v_existing is not null then
        return public.tearx_shop_order_json(v_existing)
               || jsonb_build_object('duplicate', true);
      end if;
      if v_try >= 8 then raise; end if;
    end;
  end loop;
  insert into public.tearx_shop_order_items
    (shop_order_id, product_slug, product_name_snapshot, unit_price_inr, quantity)
  select v_id, p.slug, p.name, p.price, l.qty
    from _tearx_shop_lines l join public.ecobrew_products p on p.slug = l.slug;
  return public.tearx_shop_order_json(v_id)
         || jsonb_build_object('duplicate', false);
end;
$$;

-- Admin shop-order transition. Forward pipeline only (plus cancel from any
-- open stage); same status is a no-op. The first approval decrements
-- TRACKED store counts all-or-nothing (insufficient refuses the whole
-- transition; untracked lines are reported, never counted). Cancelling
-- after a decrement restores exactly the movements that were recorded,
-- once. Fulfilled and cancelled are final.
create or replace function public.tearx_shop_order_transition(
  p_id uuid, p_status text, p_admin text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.tearx_shop_orders%rowtype; r record;
  v_untracked jsonb := '[]'::jsonb; v_moves jsonb := '[]'::jsonb;
  v_allowed boolean;
begin
  if coalesce(btrim(p_admin), '') = '' then
    raise exception 'invalid_admin' using errcode = '22023'; end if;
  select * into v from public.tearx_shop_orders where id = p_id for update;
  if not found then raise exception 'shop_order_not_found' using errcode = 'P0002'; end if;
  if p_status = v.status then
    return jsonb_build_object('id', v.id, 'reference', v.reference,
      'status', v.status, 'noop', true,
      'stock_decremented_at', v.stock_decremented_at,
      'stock_restored_at', v.stock_restored_at,
      'untracked_slugs', '[]'::jsonb, 'movements', '[]'::jsonb);
  end if;
  v_allowed := (v.status, p_status) in (
    ('new','reviewing'), ('new','approved'), ('new','cancelled'),
    ('reviewing','approved'), ('reviewing','cancelled'),
    ('approved','in_production'), ('approved','ready'), ('approved','cancelled'),
    ('in_production','ready'), ('in_production','cancelled'),
    ('ready','fulfilled'), ('ready','cancelled'));
  if not coalesce(v_allowed, false) then
    raise exception 'invalid_transition' using errcode = '23514'; end if;

  if p_status = 'approved' and v.stock_decremented_at is null then
    perform 1 from public.ecobrew_products p
      where p.slug in (select product_slug from public.tearx_shop_order_items
                       where shop_order_id = p_id)
      order by p.slug for update;
    if exists (select 1 from public.tearx_shop_order_items i
               join public.ecobrew_products p on p.slug = i.product_slug
               where i.shop_order_id = p_id and p.stock_count is not null
                 and p.stock_count < i.quantity) then
      raise exception 'insufficient_stock' using errcode = '23514';
    end if;
    for r in select i.product_slug, i.quantity, p.stock_count
               from public.tearx_shop_order_items i
               join public.ecobrew_products p on p.slug = i.product_slug
              where i.shop_order_id = p_id order by i.product_slug
    loop
      if r.stock_count is null then
        v_untracked := v_untracked || to_jsonb(r.product_slug);
        continue;
      end if;
      insert into public.tearx_stock_movements
        (product_slug, delta, reason, shop_order_id, stock_before, stock_after,
         idempotency_key, created_by)
      values (r.product_slug, -r.quantity, 'shop_order_approved', p_id,
        r.stock_count, r.stock_count - r.quantity,
        'shop:' || p_id || ':' || r.product_slug || ':approved', left(p_admin, 120))
      on conflict (idempotency_key) do nothing;
      if not found then continue; end if;
      update public.ecobrew_products
         set stock_count = stock_count - r.quantity,
             in_stock = (stock_count - r.quantity) > 0
       where slug = r.product_slug;
      v_moves := v_moves || jsonb_build_object('slug', r.product_slug,
        'delta', -r.quantity, 'stock_before', r.stock_count,
        'stock_after', r.stock_count - r.quantity);
    end loop;
    v.stock_decremented_at := now();
  end if;

  if p_status = 'cancelled' and v.stock_decremented_at is not null
     and v.stock_restored_at is null then
    perform 1 from public.ecobrew_products p
      where p.slug in (select product_slug from public.tearx_stock_movements
                       where shop_order_id = p_id
                         and reason = 'shop_order_approved')
      order by p.slug for update;
    for r in select m.product_slug, -m.delta as quantity, p.stock_count
               from public.tearx_stock_movements m
               join public.ecobrew_products p on p.slug = m.product_slug
              where m.shop_order_id = p_id and m.reason = 'shop_order_approved'
              order by m.product_slug
    loop
      -- Untracked since approval: there is no count to give back to.
      if r.stock_count is null then
        v_untracked := v_untracked || to_jsonb(r.product_slug);
        continue;
      end if;
      insert into public.tearx_stock_movements
        (product_slug, delta, reason, shop_order_id, stock_before, stock_after,
         idempotency_key, created_by)
      values (r.product_slug, r.quantity, 'shop_order_cancelled_restore', p_id,
        r.stock_count, r.stock_count + r.quantity,
        'shop:' || p_id || ':' || r.product_slug || ':restore', left(p_admin, 120))
      on conflict (idempotency_key) do nothing;
      if not found then continue; end if;
      update public.ecobrew_products
         set stock_count = stock_count + r.quantity, in_stock = true
       where slug = r.product_slug;
      v_moves := v_moves || jsonb_build_object('slug', r.product_slug,
        'delta', r.quantity, 'stock_before', r.stock_count,
        'stock_after', r.stock_count + r.quantity);
    end loop;
    v.stock_restored_at := now();
  end if;

  update public.tearx_shop_orders
     set status = p_status, updated_at = now(),
         stock_decremented_at = v.stock_decremented_at,
         stock_restored_at = v.stock_restored_at
   where id = p_id;
  insert into public.tearx_vendor_audit_log
    (admin_user_id, action, entity_type, entity_id, summary)
  values (left(p_admin, 120), 'shop-order:status', 'shop_order', p_id::text,
    left('Shop order ' || v.reference || ' moved ' || v.status
         || ' to ' || p_status || '.', 300));
  return jsonb_build_object('id', v.id, 'reference', v.reference,
    'status', p_status, 'noop', false,
    'stock_decremented_at', v.stock_decremented_at,
    'stock_restored_at', v.stock_restored_at,
    'untracked_slugs', v_untracked, 'movements', v_moves);
end;
$$;

-- --------------------------------------------------------------- analytics
-- Aggregates only, Asia/Kolkata calendar days, inclusive range. Collected
-- weight uses the recorded collected date (undated collected rows are
-- reported separately, never guessed into a day); bags/buckets stay in
-- their own units. Coin liability is all-time: the ledger sum is what
-- vendors are still owed, holds included because a hold is not yet debited.
-- Shop "conversion" is orders per enquiry in the same range, labelled as
-- exactly that — the two are not one tracked cohort.
create or replace function public.tearx_admin_analytics(p_from date, p_to date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 731 then
    raise exception 'invalid_range' using errcode = '22023'; end if;
  with
  col as (
    select * from public.tearx_collection_requests
    where status = 'collected' and collected_date between p_from and p_to),
  req as (
    select * from public.tearx_collection_requests
    where (created_at at time zone 'Asia/Kolkata')::date between p_from and p_to),
  led as (
    select * from public.tearx_coin_ledger
    where (created_at at time zone 'Asia/Kolkata')::date between p_from and p_to),
  enq as (
    select * from public.tearx_retailer_enquiries
    where (created_at at time zone 'Asia/Kolkata')::date between p_from and p_to),
  ord as (
    select * from public.tearx_shop_orders
    where (created_at at time zone 'Asia/Kolkata')::date between p_from and p_to),
  bat as (
    select * from public.tearx_production_batches
    where batch_date between p_from and p_to)
  select jsonb_build_object(
    'from', p_from, 'to', p_to,
    'collections_by_day', coalesce((
      select jsonb_agg(jsonb_build_object('date', d, 'collections', n,
               'grams', g, 'kg', g / 1000.0) order by d)
      from (select collected_date d, count(*) n,
              coalesce(sum(public.tearx_collection_grams(actual_quantity, actual_unit)), 0) g
            from col group by collected_date) s), '[]'::jsonb),
    'collected_count', (select count(*) from col),
    'total_grams', (select coalesce(sum(public.tearx_collection_grams(actual_quantity, actual_unit)), 0) from col),
    'total_kg', (select coalesce(sum(public.tearx_collection_grams(actual_quantity, actual_unit)), 0) from col) / 1000.0,
    'bags', (select coalesce(sum(actual_quantity), 0) from col where actual_unit = 'bag'),
    'buckets', (select coalesce(sum(actual_quantity), 0) from col where actual_unit = 'bucket'),
    'undated_collected_count', (select count(*) from public.tearx_collection_requests
      where status = 'collected' and collected_date is null),
    'undated_collected_grams', (select coalesce(sum(public.tearx_collection_grams(actual_quantity, actual_unit)), 0)
      from public.tearx_collection_requests
      where status = 'collected' and collected_date is null),
    'funnel', jsonb_build_object(
      'new', (select count(*) from req where status = 'new'),
      'scheduled', (select count(*) from req where status = 'scheduled'),
      'collected', (select count(*) from req where status = 'collected'),
      'closed', (select count(*) from req where status = 'closed'),
      'requests', (select count(*) from req)),
    'repeat_vendors', (select count(*) from (
      select vendor_account_id from col where vendor_account_id is not null
      group by vendor_account_id having count(*) >= 2) s),
    'vendors_collected', (select count(distinct vendor_account_id) from col),
    'approved_vendors', (select count(*) from public.tearx_vendor_accounts
      where approval_status = 'approved'),
    'coins', jsonb_build_object(
      'credited', (select coalesce(sum(coins), 0) from led where entry_type = 'order_credit'),
      'redeemed_paid', (select coalesce(-sum(coins), 0) from led where entry_type = 'redemption_debit'),
      'manual_net', (select coalesce(sum(coins), 0) from led where entry_type = 'manual_adjustment'),
      'liability_coins', (select coalesce(sum(coins), 0) from public.tearx_coin_ledger),
      'held_coins', (select coalesce(sum(coins), 0) from public.tearx_coin_redemptions
        where status in ('pending','approved')),
      'by_day', coalesce((
        select jsonb_agg(jsonb_build_object('date', d, 'credited', c, 'redeemed_paid', r) order by d)
        from (select (created_at at time zone 'Asia/Kolkata')::date d,
                coalesce(sum(coins) filter (where entry_type = 'order_credit'), 0) c,
                coalesce(-sum(coins) filter (where entry_type = 'redemption_debit'), 0) r
              from led group by 1) s), '[]'::jsonb)),
    'shops', jsonb_build_object(
      'enquiries', (select count(*) from enq),
      'orders', (select count(*) from ord),
      'orders_per_enquiry', case when (select count(*) from enq) = 0 then null
        else round((select count(*) from ord)::numeric / (select count(*) from enq), 3) end,
      'order_total_inr', (select coalesce(sum(total_inr), 0) from ord where status <> 'cancelled'),
      'by_status', coalesce((
        select jsonb_object_agg(status, n) from (
          select status, count(*) n from ord group by status) s), '{}'::jsonb),
      'enquiries_by_status', coalesce((
        select jsonb_object_agg(status, n) from (
          select status, count(*) n from enq group by status) s), '{}'::jsonb)),
    'batches', jsonb_build_object(
      'count', (select count(*) from bat),
      'by_status', coalesce((
        select jsonb_object_agg(status, n) from (
          select status, count(*) n from bat group by status) s), '{}'::jsonb),
      'planned_qty', (select coalesce(sum(o.planned_qty), 0) from public.tearx_batch_outputs o
        where o.batch_id in (select id from bat)),
      'ready_qty', (select coalesce(sum(o.ready_qty), 0) from public.tearx_batch_outputs o
        where o.batch_id in (select id from bat)),
      'damaged_qty', (select coalesce(sum(o.damaged_qty), 0) from public.tearx_batch_outputs o
        where o.batch_id in (select id from bat)),
      'applied_qty', (select coalesce(sum(o.applied_qty), 0) from public.tearx_batch_outputs o
        where o.batch_id in (select id from bat))),
    'stock', coalesce((
      select jsonb_agg(jsonb_build_object('slug', p.slug, 'name', p.name,
               'stock_count', p.stock_count, 'in_stock', p.in_stock,
               'unapplied_ready', coalesce(u.units, 0)) order by p.slug)
      from public.ecobrew_products p
      left join (select product_slug, sum(ready_qty - applied_qty) units
                 from public.tearx_batch_outputs group by product_slug) u
        on u.product_slug = p.slug), '[]'::jsonb))
  into v;
  return v;
end;
$$;

-- ------------------------------------------------------------------- grants
revoke all on function public.tearx_email_claim(text, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.tearx_vendor_qr_card() from public, anon, authenticated;
revoke all on function public.tearx_vendor_totals() from public, anon, authenticated;
revoke all on function public.tearx_batch_apply_stock(uuid, text, text[]) from public, anon, authenticated;
revoke all on function public.tearx_shop_order_submit(jsonb) from public, anon, authenticated;
revoke all on function public.tearx_shop_order_transition(uuid, text, text) from public, anon, authenticated;
revoke all on function public.tearx_admin_analytics(date, date) from public, anon, authenticated;
grant execute on function public.tearx_email_claim(text, uuid, text, text, text) to service_role;
grant execute on function public.tearx_vendor_qr_card() to authenticated;
grant execute on function public.tearx_vendor_totals() to authenticated;
grant execute on function public.tearx_batch_apply_stock(uuid, text, text[]) to service_role;
grant execute on function public.tearx_shop_order_submit(jsonb) to anon, authenticated, service_role;
grant execute on function public.tearx_shop_order_transition(uuid, text, text) to service_role;
grant execute on function public.tearx_admin_analytics(date, date) to service_role;
