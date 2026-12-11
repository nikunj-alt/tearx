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
