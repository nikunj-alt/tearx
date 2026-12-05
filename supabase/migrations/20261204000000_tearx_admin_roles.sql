-- TeaRX admin roles migration
--
-- Ports StuVity's role-based admin model into TeaRX:
--   * ecobrew_users gains a `role` column ('customer' default | 'admin') and a
--     `supabase_auth_id` column linking a row to its Supabase Auth user (set
--     for Google OAuth sign-ins by the app's ensureUserRow()).
--   * public.is_admin(p_uid) — a SECURITY DEFINER RPC — answers whether that
--     auth user's row has role = 'admin'. The server calls it with the stable
--     id from the verified session cookie (see src/lib/server/admin-role.ts).
--   * A trigger prevents non-admin actors from editing a role. service_role
--     (our server) is unaffected because auth.uid() is null for it.
--
-- To grant yourself admin access after your first Google sign-in, run (with
-- your Supabase Auth user id — see Dashboard → Authentication → Users):
--   update public.ecobrew_users set role = 'admin'
--   where supabase_auth_id = '<YOUR_SUPABASE_AUTH_ID>';

alter table public.ecobrew_users
  add column if not exists role text not null default 'customer'
  check (role in ('customer', 'admin'));

alter table public.ecobrew_users
  add column if not exists supabase_auth_id uuid;

create unique index if not exists ecobrew_users_supabase_auth_id_key
  on public.ecobrew_users (supabase_auth_id)
  where supabase_auth_id is not null;

-- True iff the given Supabase Auth user id holds an admin row.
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

-- Nobody except an already-admin actor may flip roles (mirrors StuVity's
-- protect_profile_role trigger).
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
