-- TeaRX Coins: the 10% vendor pool as a real, auditable ledger.
--
-- Rules (mirrored for previews in src/lib/coins.ts; this SQL is the
-- authority): 10% of a delivered order's total charged (ecobrew_orders
-- .subtotal, shipping included) is ONE pool divided among supplying
-- vendors — never 10% each. 1 coin = 10 paise, so
-- pool_coins = floor(round(subtotal * 100) / 100) and a sub-coin
-- remainder is not credited to anyone. A vendor's weight is their
-- cumulative collected chai patti in kg/g on collections linked to their
-- approved portal account, up to the moment an admin distributes the
-- order (bags/buckets have no honest fixed weight and never count, and
-- unlinked public-form collections belong to no account). Coins split by
-- weight with the largest-remainder method, ties by vendor id, so the
-- credited coins always add up to the pool exactly; a share under one
-- coin writes no ledger row. Vendors redeem in blocks of 200 coins (₹20),
-- one active request at a time; a pending/approved redemption holds its
-- coins (available = ledger sum - holds), a rejected one releases the
-- hold, and a paid one writes the negative ledger entry plus a real
-- tearx_vendor_payouts record in the same transaction, so nothing is
-- double counted and no money moves by itself.
--
-- The program row is created when this migration is applied, so
-- starts_at is the apply moment: only orders created from then on can
-- ever be distributed, and every historical delivered order is excluded
-- for good. A settled order can no longer be deleted (the settlement
-- references it) — the money trail wins over tidiness.
--
-- Access: vendors may read the program start and their own ledger and
-- redemptions, and may call exactly one function (request a redemption).
-- There are no vendor insert/update/delete policies anywhere here;
-- settlements are service-role only, and distribution, adjustments and
-- redemption decisions are service-role RPCs behind the admin API's
-- adminGuard. Additive and safe to re-run.

create table if not exists public.tearx_coin_program (
  id boolean primary key default true check (id),
  starts_at timestamptz not null default now()
);
insert into public.tearx_coin_program default values
  on conflict (id) do nothing;

-- One row per distributed order; the unique order_id is the hard backstop
-- against distributing the same pool twice.
create table if not exists public.tearx_coin_settlements (
  id uuid primary key default gen_random_uuid(),
  order_id text not null unique references public.ecobrew_orders(id),
  order_total_paise bigint not null check (order_total_paise > 0),
  pool_coins bigint not null check (pool_coins > 0),
  basis_total_grams bigint not null check (basis_total_grams > 0),
  distributed_by text not null check (char_length(distributed_by) between 1 and 120),
  created_at timestamptz not null default now()
);
create index if not exists tearx_coin_settlements_created_idx
  on public.tearx_coin_settlements (created_at desc);

create table if not exists public.tearx_coin_redemptions (
  id uuid primary key default gen_random_uuid(),
  vendor_account_id uuid not null references public.tearx_vendor_accounts(id),
  coins bigint not null check (coins > 0 and coins % 200 = 0),
  status text not null default 'pending'
    check (status in ('pending','approved','paid','rejected')),
  payout_id uuid references public.tearx_vendor_payouts(id),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  paid_at timestamptz,
  check (status <> 'paid' or (payout_id is not null and paid_at is not null))
);
-- One active request per vendor, whatever races the RPC lock missed.
create unique index if not exists tearx_coin_redemptions_one_active
  on public.tearx_coin_redemptions (vendor_account_id)
  where status in ('pending','approved');
create index if not exists tearx_coin_redemptions_vendor_idx
  on public.tearx_coin_redemptions (vendor_account_id, created_at desc);
create index if not exists tearx_coin_redemptions_status_idx
  on public.tearx_coin_redemptions (status, created_at desc);

-- Append-only money trail: order credits, manual adjustments (reason
-- always required) and redemption debits. No update or delete path exists
-- in any RPC or policy; a mistake is fixed with a new adjustment.
create table if not exists public.tearx_coin_ledger (
  id uuid primary key default gen_random_uuid(),
  vendor_account_id uuid not null references public.tearx_vendor_accounts(id),
  settlement_id uuid references public.tearx_coin_settlements(id),
  redemption_id uuid references public.tearx_coin_redemptions(id),
  entry_type text not null
    check (entry_type in ('order_credit','manual_adjustment','redemption_debit')),
  coins bigint not null check (coins <> 0),
  order_reference text check (char_length(order_reference) <= 120),
  vendor_grams bigint check (vendor_grams > 0),
  basis_total_grams bigint check (basis_total_grams > 0),
  reason text check (char_length(reason) <= 500),
  created_by text check (char_length(created_by) <= 120),
  created_at timestamptz not null default now(),
  check (
    (entry_type = 'order_credit' and settlement_id is not null
      and redemption_id is null and coins > 0 and order_reference is not null
      and vendor_grams is not null and basis_total_grams is not null)
    or (entry_type = 'manual_adjustment' and settlement_id is null
      and redemption_id is null and reason is not null and btrim(reason) <> '')
    or (entry_type = 'redemption_debit' and redemption_id is not null
      and settlement_id is null and coins < 0)
  )
);
create unique index if not exists tearx_coin_ledger_settlement_vendor
  on public.tearx_coin_ledger (settlement_id, vendor_account_id)
  where settlement_id is not null;
create unique index if not exists tearx_coin_ledger_redemption_debit
  on public.tearx_coin_ledger (redemption_id)
  where redemption_id is not null;
create index if not exists tearx_coin_ledger_vendor_idx
  on public.tearx_coin_ledger (vendor_account_id, created_at desc);
create index if not exists tearx_coin_ledger_created_idx
  on public.tearx_coin_ledger (created_at desc);

alter table public.tearx_coin_program enable row level security;
alter table public.tearx_coin_settlements enable row level security;
alter table public.tearx_coin_redemptions enable row level security;
alter table public.tearx_coin_ledger enable row level security;

drop policy if exists tearx_coin_program_authenticated_select on public.tearx_coin_program;
create policy tearx_coin_program_authenticated_select on public.tearx_coin_program
  for select to authenticated using (true);
drop policy if exists tearx_coin_ledger_own_select on public.tearx_coin_ledger;
create policy tearx_coin_ledger_own_select on public.tearx_coin_ledger
  for select to authenticated using (vendor_account_id = auth.uid());
drop policy if exists tearx_coin_redemptions_own_select on public.tearx_coin_redemptions;
create policy tearx_coin_redemptions_own_select on public.tearx_coin_redemptions
  for select to authenticated using (vendor_account_id = auth.uid());
-- Settlements deliberately have no policies at all: order totals are
-- admin business, and a vendor's own ledger rows already carry their
-- order reference, weight and basis.

revoke all on public.tearx_coin_program from anon, authenticated;
revoke all on public.tearx_coin_settlements from anon, authenticated;
revoke all on public.tearx_coin_redemptions from anon, authenticated;
revoke all on public.tearx_coin_ledger from anon, authenticated;
grant select on public.tearx_coin_program to authenticated;
grant select on public.tearx_coin_redemptions to authenticated;
grant select on public.tearx_coin_ledger to authenticated;
grant all on public.tearx_coin_program to service_role;
grant all on public.tearx_coin_settlements to service_role;
grant all on public.tearx_coin_redemptions to service_role;
grant all on public.tearx_coin_ledger to service_role;

-- Distribute one delivered order's pool. Service role only (the admin
-- API, after adminGuard). Raises stable codes: invalid_admin,
-- program_not_started, order_not_found, before_program, not_delivered,
-- already_distributed, pool_too_small, no_eligible_vendors.
create or replace function public.tearx_coins_distribute_order(p_order_id text, p_admin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin text := btrim(coalesce(p_admin, ''));
  v_starts_at timestamptz;
  v_order record;
  v_total_paise bigint;
  v_pool bigint;
  v_weights jsonb;
  v_basis bigint;
  v_eligible integer;
  v_settlement uuid;
  v_credited integer;
begin
  if char_length(v_admin) not between 1 and 120 then
    raise exception 'invalid_admin';
  end if;
  if p_order_id is null or btrim(p_order_id) = '' then
    raise exception 'order_not_found';
  end if;
  -- Serialize distributions of this order so a double click gets the
  -- clean already_distributed code; the unique order_id is the backstop.
  perform pg_advisory_xact_lock(hashtext('tearx_coins_order:' || p_order_id));
  select starts_at into v_starts_at from public.tearx_coin_program where id;
  if v_starts_at is null then
    raise exception 'program_not_started';
  end if;
  select o.id, o.subtotal, o.status, o.created_at into v_order
    from public.ecobrew_orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  if v_order.created_at < v_starts_at then
    raise exception 'before_program';
  end if;
  if v_order.status <> 'delivered' then
    raise exception 'not_delivered';
  end if;
  if exists (select 1 from public.tearx_coin_settlements s where s.order_id = p_order_id) then
    raise exception 'already_distributed';
  end if;
  v_total_paise := round(v_order.subtotal * 100)::bigint;
  v_pool := v_total_paise / 100; -- 10% of the total in 10-paise coins
  if v_total_paise <= 0 or v_pool <= 0 then
    raise exception 'pool_too_small';
  end if;
  -- One snapshot of the eligible weights, used for both the settlement
  -- basis and the allocation, so a collection saved mid-transaction can
  -- never make the two disagree.
  select coalesce(jsonb_agg(jsonb_build_object(
           'vendor_account_id', w.vendor_account_id, 'grams', w.grams)
           order by w.vendor_account_id), '[]'::jsonb),
         coalesce(sum(w.grams), 0), count(*)
    into v_weights, v_basis, v_eligible
    from (
      select per_row.vendor_account_id, sum(per_row.grams) as grams
      from (
        select c.vendor_account_id,
               (case when c.actual_unit = 'kg'
                     then round(c.actual_quantity * 1000)
                     else round(c.actual_quantity) end)::bigint as grams
        from public.tearx_collection_requests c
        join public.tearx_vendor_accounts a on a.id = c.vendor_account_id
        where a.approval_status = 'approved'
          and c.status = 'collected'
          and c.actual_quantity > 0
          and c.actual_unit in ('kg','g')
      ) per_row
      group by per_row.vendor_account_id
      having sum(per_row.grams) > 0
    ) w;
  if v_eligible = 0 or v_basis <= 0 then
    raise exception 'no_eligible_vendors';
  end if;
  insert into public.tearx_coin_settlements
    (order_id, order_total_paise, pool_coins, basis_total_grams, distributed_by)
  values (p_order_id, v_total_paise, v_pool, v_basis, v_admin)
  returning id into v_settlement;
  -- Largest remainder: floor shares, then one extra coin each to the
  -- biggest remainders, ties by vendor id. Shares under one coin write
  -- no row; the rows written still sum to the pool exactly.
  insert into public.tearx_coin_ledger
    (vendor_account_id, settlement_id, entry_type, coins, order_reference,
     vendor_grams, basis_total_grams, created_by)
  select f.vendor_account_id, v_settlement, 'order_credit', f.coins,
         left(p_order_id, 120), f.grams, v_basis, v_admin
  from (
    select r.vendor_account_id, r.grams,
           r.base + (case when r.rn <= v_pool - r.base_total then 1 else 0 end) as coins
    from (
      select c.vendor_account_id, c.grams, c.base,
             sum(c.base) over () as base_total,
             row_number() over (order by c.remainder desc, c.vendor_account_id asc) as rn
      from (
        select w.vendor_account_id, w.grams,
               (v_pool * w.grams) / v_basis as base,
               (v_pool * w.grams) % v_basis as remainder
        from jsonb_to_recordset(v_weights)
          as w(vendor_account_id uuid, grams bigint)
      ) c
    ) r
  ) f
  where f.coins > 0;
  get diagnostics v_credited = row_count;
  insert into public.tearx_vendor_audit_log
    (admin_user_id, action, entity_type, entity_id, summary)
  values (v_admin, 'coins:distribute', 'coins', left(p_order_id, 120),
          left(format('TeaRX Coins distributed for order %s to %s vendor(s).',
                      p_order_id, v_credited), 300));
  return jsonb_build_object(
    'settlement_id', v_settlement, 'order_id', p_order_id,
    'order_total_paise', v_total_paise, 'pool_coins', v_pool,
    'basis_total_grams', v_basis, 'eligible_vendor_count', v_eligible,
    'credited_vendor_count', v_credited);
end;
$$;

-- A vendor asks to redeem. The only coins function a browser role may
-- call, and it only ever acts on auth.uid(). Stable codes:
-- not_approved, invalid_blocks, active_request, insufficient.
create or replace function public.tearx_coins_request_redemption(p_coins bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vendor uuid := auth.uid();
  v_available bigint;
  v_row record;
begin
  if v_vendor is null then
    raise exception 'not_approved';
  end if;
  -- Per-vendor lock: balance check and insert cannot race another
  -- request, adjustment or payout for the same vendor.
  perform pg_advisory_xact_lock(hashtext('tearx_coins_vendor:' || v_vendor::text));
  if not exists (select 1 from public.tearx_vendor_accounts a
                 where a.id = v_vendor and a.approval_status = 'approved') then
    raise exception 'not_approved';
  end if;
  if p_coins is null or p_coins <= 0 or p_coins % 200 <> 0 then
    raise exception 'invalid_blocks';
  end if;
  if exists (select 1 from public.tearx_coin_redemptions r
             where r.vendor_account_id = v_vendor
               and r.status in ('pending','approved')) then
    raise exception 'active_request';
  end if;
  select coalesce((select sum(l.coins) from public.tearx_coin_ledger l
                   where l.vendor_account_id = v_vendor), 0)
       - coalesce((select sum(r.coins) from public.tearx_coin_redemptions r
                   where r.vendor_account_id = v_vendor
                     and r.status in ('pending','approved')), 0)
    into v_available;
  if p_coins > v_available then
    raise exception 'insufficient';
  end if;
  insert into public.tearx_coin_redemptions (vendor_account_id, coins)
  values (v_vendor, p_coins)
  returning id, coins, status, created_at into v_row;
  return jsonb_build_object('id', v_row.id, 'coins', v_row.coins,
                            'status', v_row.status, 'created_at', v_row.created_at);
end;
$$;

-- Manual correction, either direction, reason always. Service role only.
-- Stable codes: invalid_admin, invalid_adjustment, reason_required,
-- invalid_reason, vendor_not_found, insufficient.
create or replace function public.tearx_coins_adjust(
  p_vendor uuid, p_coins bigint, p_reason text, p_admin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin text := btrim(coalesce(p_admin, ''));
  v_reason text := btrim(coalesce(p_reason, ''));
  v_available bigint;
  v_id uuid;
begin
  if char_length(v_admin) not between 1 and 120 then
    raise exception 'invalid_admin';
  end if;
  if p_coins is null or p_coins = 0 or abs(p_coins) > 1000000 then
    raise exception 'invalid_adjustment';
  end if;
  if v_reason = '' then
    raise exception 'reason_required';
  end if;
  if char_length(v_reason) > 500 then
    raise exception 'invalid_reason';
  end if;
  if p_vendor is null then
    raise exception 'vendor_not_found';
  end if;
  perform pg_advisory_xact_lock(hashtext('tearx_coins_vendor:' || p_vendor::text));
  if not exists (select 1 from public.tearx_vendor_accounts a where a.id = p_vendor) then
    raise exception 'vendor_not_found';
  end if;
  select coalesce((select sum(l.coins) from public.tearx_coin_ledger l
                   where l.vendor_account_id = p_vendor), 0)
       - coalesce((select sum(r.coins) from public.tearx_coin_redemptions r
                   where r.vendor_account_id = p_vendor
                     and r.status in ('pending','approved')), 0)
    into v_available;
  if v_available + p_coins < 0 then
    raise exception 'insufficient';
  end if;
  insert into public.tearx_coin_ledger
    (vendor_account_id, entry_type, coins, reason, created_by)
  values (p_vendor, 'manual_adjustment', p_coins, v_reason, v_admin)
  returning id into v_id;
  -- No amount and no reason body in the audit summary, like every other
  -- vendor audit row; the ledger row itself carries both.
  insert into public.tearx_vendor_audit_log
    (admin_user_id, action, entity_type, entity_id, summary)
  values (v_admin, 'coins:adjust', 'coins', p_vendor::text,
          'Manual TeaRX Coins adjustment recorded for a vendor account.');
  return jsonb_build_object('id', v_id, 'vendor_account_id', p_vendor,
                            'coins', p_coins,
                            'available_coins', v_available + p_coins);
end;
$$;

-- Decide a redemption: p_action is 'approve', 'reject' or 'pay'.
-- pending -> approved/rejected, approved -> paid/rejected; paying always
-- needs the approval first. Paid writes the payout record and the ledger
-- debit in this same transaction — it records money paid outside the
-- system, it never sends any. Service role only. Stable codes:
-- invalid_admin, invalid_action, redemption_not_found,
-- invalid_transition, insufficient.
create or replace function public.tearx_coins_decide_redemption(
  p_id uuid, p_action text, p_admin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin text := btrim(coalesce(p_admin, ''));
  v_vendor uuid;
  v_row record;
  v_payout uuid;
  v_ledger bigint;
begin
  if char_length(v_admin) not between 1 and 120 then
    raise exception 'invalid_admin';
  end if;
  if p_action is null or p_action not in ('approve','reject','pay') then
    raise exception 'invalid_action';
  end if;
  select r.vendor_account_id into v_vendor
    from public.tearx_coin_redemptions r where r.id = p_id;
  if v_vendor is null then
    raise exception 'redemption_not_found';
  end if;
  perform pg_advisory_xact_lock(hashtext('tearx_coins_vendor:' || v_vendor::text));
  select r.id, r.vendor_account_id, r.coins, r.status into v_row
    from public.tearx_coin_redemptions r where r.id = p_id for update;
  if not found then
    raise exception 'redemption_not_found';
  end if;
  if p_action = 'approve' and v_row.status = 'pending' then
    update public.tearx_coin_redemptions
      set status = 'approved', decided_at = now() where id = p_id;
  elsif p_action = 'reject' and v_row.status in ('pending','approved') then
    update public.tearx_coin_redemptions
      set status = 'rejected', decided_at = now() where id = p_id;
  elsif p_action = 'pay' and v_row.status = 'approved' then
    -- The hold should make this impossible; check anyway rather than
    -- ever letting a ledger go negative.
    select coalesce(sum(l.coins), 0) into v_ledger
      from public.tearx_coin_ledger l where l.vendor_account_id = v_vendor;
    if v_ledger < v_row.coins then
      raise exception 'insufficient';
    end if;
    v_payout := gen_random_uuid();
    insert into public.tearx_vendor_payouts
      (id, vendor_account_id, amount, payout_date, period, note)
    values (v_payout, v_vendor, v_row.coins::numeric / 10, current_date,
            'TeaRX Coins redemption',
            format('TeaRX Coins redemption (%s coins).', v_row.coins));
    insert into public.tearx_coin_ledger
      (vendor_account_id, redemption_id, entry_type, coins, reason, created_by)
    values (v_vendor, p_id, 'redemption_debit', -v_row.coins,
            'TeaRX Coins redemption paid.', v_admin);
    update public.tearx_coin_redemptions
      set status = 'paid', payout_id = v_payout, paid_at = now() where id = p_id;
  else
    raise exception 'invalid_transition';
  end if;
  insert into public.tearx_vendor_audit_log
    (admin_user_id, action, entity_type, entity_id, summary)
  values (v_admin, 'coins:redemption', 'coins', p_id::text,
          case p_action
            when 'approve' then 'TeaRX Coins redemption approved.'
            when 'reject' then 'TeaRX Coins redemption rejected.'
            else 'TeaRX Coins redemption marked paid.'
          end);
  return jsonb_build_object(
    'id', p_id, 'vendor_account_id', v_vendor, 'coins', v_row.coins,
    'status', case p_action when 'approve' then 'approved'
                            when 'reject' then 'rejected' else 'paid' end,
    'payout_id', v_payout);
end;
$$;

revoke all on function public.tearx_coins_distribute_order(text, text) from public, anon, authenticated;
revoke all on function public.tearx_coins_request_redemption(bigint) from public, anon, authenticated;
revoke all on function public.tearx_coins_adjust(uuid, bigint, text, text) from public, anon, authenticated;
revoke all on function public.tearx_coins_decide_redemption(uuid, text, text) from public, anon, authenticated;
grant execute on function public.tearx_coins_distribute_order(text, text) to service_role;
grant execute on function public.tearx_coins_request_redemption(bigint) to authenticated;
grant execute on function public.tearx_coins_adjust(uuid, bigint, text, text) to service_role;
grant execute on function public.tearx_coins_decide_redemption(uuid, text, text) to service_role;
