-- TeaRX unified ecosystem (original): one ECOBREW DB for main + vendors.
create table if not exists public.tearx_user_roles(
 auth_user_id uuid not null, role text not null check(role in('customer','vendor','shop','manager','admin')),
 source text not null default 'ecosystem', created_at timestamptz not null default now(),
 primary key(auth_user_id,role));
create table if not exists public.tearx_notifications(
 id uuid primary key default gen_random_uuid(), recipient_auth_id uuid,
 recipient_email text, kind text not null, title text not null, body text not null default '',
 entity_type text, entity_id text, read_at timestamptz, created_at timestamptz not null default now());
create index if not exists tearx_notifications_recipient_idx on public.tearx_notifications(recipient_auth_id,created_at desc);
create table if not exists public.tearx_addresses(
 id uuid primary key default gen_random_uuid(), auth_user_id uuid not null, label text not null default 'Home',
 line text not null, city text not null, state text, pincode text, phone text,
 is_default boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create unique index if not exists tearx_addresses_one_default on public.tearx_addresses(auth_user_id) where is_default;
create table if not exists public.tearx_shops(
 id uuid primary key default gen_random_uuid(), owner_auth_id uuid, name text not null, business_type text,
 contact_name text, phone text, email text, area text, city text, status text not null default 'enquiry',
 source_enquiry_id uuid unique references public.tearx_retailer_enquiries(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.tearx_deliveries(
 id uuid primary key default gen_random_uuid(), order_id text references public.ecobrew_orders(id) on delete cascade,
 shop_order_id uuid references public.tearx_shop_orders(id) on delete set null,
 collection_request_id uuid references public.tearx_collection_requests(id) on delete set null,
 vendor_account_id uuid references public.tearx_vendor_accounts(id) on delete set null,
 kind text not null check(kind in('customer_delivery','shop_delivery','chai_collection')),
 status text not null default 'pending', planned_at timestamptz, completed_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(order_id,kind), unique(collection_request_id,kind));
create table if not exists public.tearx_ecosystem_audit(
 id uuid primary key default gen_random_uuid(), actor_auth_id uuid, actor_label text,
 action text not null, entity_type text not null, entity_id text, summary text not null default '',
 metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now());
create table if not exists public.tearx_blocked_domains(
 domain text primary key, reason text, created_at timestamptz not null default now());
insert into public.tearx_blocked_domains(domain,reason) values
 ('mailinator.com','disposable'),('tempmail.com','disposable'),('guerrillamail.com','disposable'),
 ('10minutemail.com','disposable'),('yopmail.com','disposable') on conflict do nothing;
create table if not exists public.tearx_email_events(
 id uuid primary key default gen_random_uuid(), recipient_email text, kind text not null,
 entity_type text, entity_id text, status text not null default 'queued', detail text,
 created_at timestamptz not null default now());

alter table public.tearx_user_roles enable row level security;
alter table public.tearx_notifications enable row level security;
alter table public.tearx_addresses enable row level security;
alter table public.tearx_shops enable row level security;
alter table public.tearx_deliveries enable row level security;
alter table public.tearx_ecosystem_audit enable row level security;
alter table public.tearx_blocked_domains enable row level security;
alter table public.tearx_email_events enable row level security;
drop policy if exists tearx_roles_own on public.tearx_user_roles;
create policy tearx_roles_own on public.tearx_user_roles for select to authenticated using(auth_user_id=auth.uid());
drop policy if exists tearx_notif_own on public.tearx_notifications;
create policy tearx_notif_own on public.tearx_notifications for select to authenticated using(recipient_auth_id=auth.uid());
drop policy if exists tearx_notif_read_own on public.tearx_notifications;
create policy tearx_notif_read_own on public.tearx_notifications for update to authenticated using(recipient_auth_id=auth.uid()) with check(recipient_auth_id=auth.uid());
drop policy if exists tearx_addr_own on public.tearx_addresses;
create policy tearx_addr_own on public.tearx_addresses for all to authenticated using(auth_user_id=auth.uid()) with check(auth_user_id=auth.uid());
drop policy if exists tearx_shops_own on public.tearx_shops;
create policy tearx_shops_own on public.tearx_shops for select to authenticated using(owner_auth_id=auth.uid());
drop policy if exists tearx_deliveries_vendor on public.tearx_deliveries;
create policy tearx_deliveries_vendor on public.tearx_deliveries for select to authenticated using(vendor_account_id=auth.uid());
-- audit/blocked/email_events: service-role only (no policies)

create or replace function public.tearx_my_roles() returns text[] language sql stable security definer set search_path=public as $$
 select coalesce(array_agg(role order by role),'{}') from public.tearx_user_roles where auth_user_id=auth.uid() $$;
revoke all on function public.tearx_my_roles() from public, anon;
grant execute on function public.tearx_my_roles() to authenticated;
create or replace function public.tearx_email_domain_allowed(p_email text) returns boolean language sql stable security definer set search_path=public as $$
 select not exists(select 1 from public.tearx_blocked_domains where domain=lower(split_part(coalesce(p_email,''),'@',2))) $$;
revoke all on function public.tearx_email_domain_allowed(text) from public;
grant execute on function public.tearx_email_domain_allowed(text) to anon, authenticated;

-- Masked vendor view: assigned vendor sees own deliveries/collections only; no customer PII columns.
create or replace view public.tearx_vendor_work_queue with (security_invoker=true) as
 select d.id, d.kind, d.status, d.planned_at, d.vendor_account_id,
   case when d.vendor_account_id=auth.uid() then c.area else null end as area,
   c.ready_quantity, c.preferred_date
 from public.tearx_deliveries d
 left join public.tearx_collection_requests c on c.id=d.collection_request_id
 where d.vendor_account_id=auth.uid();
grant select on public.tearx_vendor_work_queue to authenticated;

-- Backfill real data only
insert into public.tearx_user_roles(auth_user_id,role,source)
 select supabase_auth_id, case when role='admin' then 'admin' else 'customer' end,'ecobrew_users'
 from public.ecobrew_users where supabase_auth_id is not null on conflict do nothing;
insert into public.tearx_user_roles(auth_user_id,role,source)
 select id,'vendor','tearx_vendor_accounts' from public.tearx_vendor_accounts on conflict do nothing;
insert into public.tearx_addresses(auth_user_id,label,line,city,state,pincode,phone,is_default)
 select supabase_auth_id,'Home',address,city,state,pincode,phone,true from public.ecobrew_users
 where supabase_auth_id is not null and coalesce(address,'')<>'' and coalesce(city,'')<>''
 and not exists(select 1 from public.tearx_addresses a where a.auth_user_id=ecobrew_users.supabase_auth_id);
insert into public.tearx_shops(name,business_type,contact_name,phone,email,area,status,source_enquiry_id)
 select business_name,business_type,full_name,phone,email,area,coalesce(status,'enquiry'),id
 from public.tearx_retailer_enquiries on conflict(source_enquiry_id) do nothing;
insert into public.tearx_deliveries(order_id,kind,status,completed_at)
 select id,'customer_delivery',coalesce(status,'pending'),case when status='delivered' then created_at end
 from public.ecobrew_orders on conflict(order_id,kind) do nothing;
insert into public.tearx_deliveries(collection_request_id,vendor_account_id,kind,status,planned_at)
 select id,vendor_account_id,'chai_collection',coalesce(status,'pending'),
   case when planned_date is not null then planned_date::timestamptz end
 from public.tearx_collection_requests where vendor_account_id is not null
 on conflict(collection_request_id,kind) do nothing;

create or replace function public.tearx_sync_order() returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into public.tearx_deliveries(order_id,kind,status,completed_at,updated_at)
 values(new.id,'customer_delivery',coalesce(new.status,'pending'),case when new.status='delivered' then now() end,now())
 on conflict(order_id,kind) do update set status=excluded.status,completed_at=excluded.completed_at,updated_at=now();
 if tg_op='UPDATE' and old.status is distinct from new.status then
  insert into public.tearx_ecosystem_audit(action,entity_type,entity_id,summary)
  values('order_status','order',new.id,'Order status '||coalesce(old.status,'')||' -> '||coalesce(new.status,''));
  insert into public.tearx_notifications(recipient_email,kind,title,body,entity_type,entity_id)
  select email,'order_status','Order update','Your TeaRX order is now '||coalesce(new.status,'updated')||'.','order',new.id
  from public.ecobrew_users where user_id=new.user_id and coalesce(email,'')<>'';
 end if; return new; end $$;
drop trigger if exists tearx_sync_order_trg on public.ecobrew_orders;
create trigger tearx_sync_order_trg after insert or update of status on public.ecobrew_orders
 for each row execute function public.tearx_sync_order();

create or replace function public.tearx_sync_collection() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.vendor_account_id is not null then
  insert into public.tearx_deliveries(collection_request_id,vendor_account_id,kind,status,updated_at)
  values(new.id,new.vendor_account_id,'chai_collection',coalesce(new.status,'pending'),now())
  on conflict(collection_request_id,kind) do update set vendor_account_id=excluded.vendor_account_id,status=excluded.status,updated_at=now();
 end if;
 if tg_op='UPDATE' and old.status is distinct from new.status and new.vendor_account_id is not null then
  insert into public.tearx_notifications(recipient_auth_id,kind,title,body,entity_type,entity_id)
  values(new.vendor_account_id,'collection_status','Collection update','Collection is now '||coalesce(new.status,'updated')||'.','collection',new.id::text);
  insert into public.tearx_ecosystem_audit(action,entity_type,entity_id,summary)
  values('collection_status','collection',new.id::text,'Collection status -> '||coalesce(new.status,''));
 end if; return new; end $$;
drop trigger if exists tearx_sync_collection_trg on public.tearx_collection_requests;
create trigger tearx_sync_collection_trg after insert or update of status,vendor_account_id on public.tearx_collection_requests
 for each row execute function public.tearx_sync_collection();

create or replace function public.tearx_sync_coins() returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into public.tearx_notifications(recipient_auth_id,kind,title,body,entity_type,entity_id)
 values(new.vendor_account_id,'coins','TeaRX Coins update',new.coins::text||' coins ('||new.entry_type||').','coin_ledger',new.id::text);
 insert into public.tearx_ecosystem_audit(action,entity_type,entity_id,summary)
 values('coin_ledger','vendor',new.vendor_account_id::text,new.coins::text||' coins '||new.entry_type);
 return new; end $$;
drop trigger if exists tearx_sync_coins_trg on public.tearx_coin_ledger;
create trigger tearx_sync_coins_trg after insert on public.tearx_coin_ledger
 for each row execute function public.tearx_sync_coins();

create or replace function public.tearx_sync_vendor_role() returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into public.tearx_user_roles(auth_user_id,role,source) values(new.id,'vendor','tearx_vendor_accounts') on conflict do nothing;
 if tg_op='UPDATE' and old.approval_status is distinct from new.approval_status then
  insert into public.tearx_notifications(recipient_auth_id,recipient_email,kind,title,body,entity_type,entity_id)
  values(new.id,new.email,'vendor_approval','Vendor account update','Your vendor account is now '||new.approval_status||'.','vendor',new.id::text);
 end if; return new; end $$;
drop trigger if exists tearx_sync_vendor_role_trg on public.tearx_vendor_accounts;
create trigger tearx_sync_vendor_role_trg after insert or update of approval_status on public.tearx_vendor_accounts
 for each row execute function public.tearx_sync_vendor_role();

-- Realtime for notifications/deliveries (ignore if already added)
do $$ begin
 begin alter publication supabase_realtime add table public.tearx_notifications; exception when duplicate_object then null; end;
 begin alter publication supabase_realtime add table public.tearx_deliveries; exception when duplicate_object then null; end;
end $$;
