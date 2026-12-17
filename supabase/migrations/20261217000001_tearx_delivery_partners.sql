-- TeaRX delivery partners (original), same ECOBREW DB.
create table if not exists public.tearx_delivery_partners(
 id uuid primary key, full_name text not null, phone text not null, vehicle text, area text, city text,
 approval_status text not null default 'pending' check(approval_status in('pending','approved','rejected')),
 is_online boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.tearx_delivery_config(
 id boolean primary key default true check(id), base_paise bigint not null default 0 check(base_paise>=0),
 per_km_paise bigint not null default 0 check(per_km_paise>=0), updated_at timestamptz not null default now());
insert into public.tearx_delivery_config(id) values(true) on conflict do nothing;
create table if not exists public.tearx_delivery_earnings(
 id uuid primary key default gen_random_uuid(), partner_id uuid not null references public.tearx_delivery_partners(id),
 delivery_id uuid not null unique references public.tearx_deliveries(id), amount_paise bigint not null,
 distance_km numeric, status text not null default 'earned', created_at timestamptz not null default now());
alter table public.tearx_deliveries add column if not exists partner_id uuid references public.tearx_delivery_partners(id);
alter table public.tearx_deliveries add column if not exists accepted_at timestamptz;
alter table public.tearx_deliveries add column if not exists picked_up_at timestamptz;
alter table public.tearx_deliveries add column if not exists verify_code text;
alter table public.tearx_deliveries add column if not exists distance_km numeric;
update public.tearx_deliveries set verify_code=lpad((floor(random()*1000000))::int::text,6,'0') where verify_code is null;
alter table public.tearx_delivery_partners enable row level security;
alter table public.tearx_delivery_config enable row level security;
alter table public.tearx_delivery_earnings enable row level security;
drop policy if exists tearx_dp_own on public.tearx_delivery_partners;
create policy tearx_dp_own on public.tearx_delivery_partners for select to authenticated using(id=auth.uid());
drop policy if exists tearx_dp_insert_own on public.tearx_delivery_partners;
create policy tearx_dp_insert_own on public.tearx_delivery_partners for insert to authenticated
 with check(id=auth.uid() and approval_status='pending' and is_online=false);
drop policy if exists tearx_dp_update_own on public.tearx_delivery_partners;
create policy tearx_dp_update_own on public.tearx_delivery_partners for update to authenticated
 using(id=auth.uid()) with check(id=auth.uid());
-- approval_status changes blocked for self via trigger
create or replace function public.tearx_dp_guard() returns trigger language plpgsql as $$
begin if auth.uid() is not null and new.approval_status is distinct from old.approval_status then
 raise exception 'approval_admin_only'; end if; new.updated_at=now(); return new; end $$;
drop trigger if exists tearx_dp_guard_trg on public.tearx_delivery_partners;
create trigger tearx_dp_guard_trg before update on public.tearx_delivery_partners for each row execute function public.tearx_dp_guard();
drop policy if exists tearx_dc_read on public.tearx_delivery_config;
create policy tearx_dc_read on public.tearx_delivery_config for select to authenticated using(true);
drop policy if exists tearx_de_own on public.tearx_delivery_earnings;
create policy tearx_de_own on public.tearx_delivery_earnings for select to authenticated using(partner_id=auth.uid());
drop policy if exists tearx_deliveries_partner on public.tearx_deliveries;
create policy tearx_deliveries_partner on public.tearx_deliveries for select to authenticated using(partner_id=auth.uid());

create or replace function public.tearx_delivery_available()
returns table(id uuid,kind text,status text,city text,pincode text,created_at timestamptz)
language sql stable security definer set search_path=public as $$
 select d.id,d.kind,d.status, o.customer::jsonb->>'city', o.customer::jsonb->>'pincode', d.created_at
 from public.tearx_deliveries d left join public.ecobrew_orders o on o.id=d.order_id
 where d.partner_id is null and d.kind='customer_delivery'
   and coalesce(d.status,'pending') not in('delivered','cancelled','completed')
   and exists(select 1 from public.tearx_delivery_partners p where p.id=auth.uid() and p.approval_status='approved' and p.is_online)
 order by d.created_at asc limit 50 $$;
revoke all on function public.tearx_delivery_available() from public,anon;
grant execute on function public.tearx_delivery_available() to authenticated;

create or replace function public.tearx_delivery_accept(p_id uuid) returns boolean
language plpgsql security definer set search_path=public as $$
declare n int; begin
 if not exists(select 1 from public.tearx_delivery_partners where id=auth.uid() and approval_status='approved' and is_online) then raise exception 'not_approved_online'; end if;
 update public.tearx_deliveries set partner_id=auth.uid(),status='accepted',accepted_at=now(),updated_at=now()
  where id=p_id and partner_id is null; get diagnostics n=row_count;
 if n=0 then raise exception 'already_taken'; end if;
 insert into public.tearx_user_roles(auth_user_id,role,source) values(auth.uid(),'manager','delivery_partner') on conflict do nothing;
 insert into public.tearx_ecosystem_audit(actor_auth_id,action,entity_type,entity_id,summary)
  values(auth.uid(),'delivery_accepted','delivery',p_id::text,'Delivery accepted');
 return true; end $$;
revoke all on function public.tearx_delivery_accept(uuid) from public,anon;
grant execute on function public.tearx_delivery_accept(uuid) to authenticated;

create or replace function public.tearx_delivery_advance(p_id uuid,p_stage text,p_code text default null)
returns boolean language plpgsql security definer set search_path=public as $$
declare d public.tearx_deliveries; cfg public.tearx_delivery_config; amt bigint; begin
 select * into d from public.tearx_deliveries where id=p_id and partner_id=auth.uid();
 if not found then raise exception 'not_yours'; end if;
 if p_stage='picked_up' then
  if p_code is null or p_code<>d.verify_code then raise exception 'bad_code'; end if;
  update public.tearx_deliveries set status='picked_up',picked_up_at=now(),updated_at=now() where id=p_id;
 elsif p_stage='delivered' then
  if p_code is null or p_code<>d.verify_code then raise exception 'bad_code'; end if;
  update public.tearx_deliveries set status='delivered',completed_at=now(),updated_at=now() where id=p_id;
  if d.order_id is not null then update public.ecobrew_orders set status='delivered' where id=d.order_id; end if;
  select * into cfg from public.tearx_delivery_config where id=true;
  amt:=coalesce(cfg.base_paise,0)+round(coalesce(cfg.per_km_paise,0)*coalesce(d.distance_km,0));
  insert into public.tearx_delivery_earnings(partner_id,delivery_id,amount_paise,distance_km)
   values(auth.uid(),p_id,amt,d.distance_km) on conflict(delivery_id) do nothing;
  insert into public.tearx_notifications(recipient_auth_id,kind,title,body,entity_type,entity_id)
   values(auth.uid(),'delivery_earning','Delivery complete','Earned ₹'||(amt/100.0)::text||' for this delivery.','delivery',p_id::text);
 else raise exception 'bad_stage'; end if;
 insert into public.tearx_ecosystem_audit(actor_auth_id,action,entity_type,entity_id,summary)
  values(auth.uid(),'delivery_'||p_stage,'delivery',p_id::text,'Delivery '||p_stage);
 return true; end $$;
revoke all on function public.tearx_delivery_advance(uuid,text,text) from public,anon;
grant execute on function public.tearx_delivery_advance(uuid,text,text) to authenticated;

-- Active/history with full address only after accept (own rows via RLS + join here)
create or replace function public.tearx_delivery_mine()
returns table(id uuid,order_id text,status text,city text,address text,phone text,verify_code text,created_at timestamptz,completed_at timestamptz)
language sql stable security definer set search_path=public as $$
 select d.id,d.order_id,d.status,o.customer::jsonb->>'city',o.customer::jsonb->>'address',
  o.customer::jsonb->>'phone',d.verify_code,d.created_at,d.completed_at
 from public.tearx_deliveries d left join public.ecobrew_orders o on o.id=d.order_id
 where d.partner_id=auth.uid() order by d.created_at desc limit 100 $$;
revoke all on function public.tearx_delivery_mine() from public,anon;
grant execute on function public.tearx_delivery_mine() to authenticated;

do $$ begin
 begin alter publication supabase_realtime add table public.tearx_delivery_partners; exception when duplicate_object then null; end;
 begin alter publication supabase_realtime add table public.tearx_delivery_earnings; exception when duplicate_object then null; end;
end $$;
