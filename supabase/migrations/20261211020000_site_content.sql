-- Editable site content / store settings for the TeaRX admin panel.
-- Key-value store; the app falls back to built-in defaults for any missing
-- key (or if this table is unreachable), so the public site never breaks.
-- Access is service_role only: RLS is enabled with no policies, and all
-- reads/writes go through server routes (public GET merges defaults,
-- writes require the database admin role).
create table if not exists public.site_content (
  key text primary key check (key ~ '^[a-z0-9_]{1,64}$'),
  value text not null check (char_length(value) <= 8000),
  updated_at timestamptz not null default now()
);
alter table public.site_content enable row level security;

-- Seed the store settings explicitly (all other keys fall back to the
-- built-in shipped text until an admin edits them).
insert into public.site_content (key, value) values
  ('cod_enabled', 'true'),
  ('store_name', 'TeaRX')
on conflict (key) do nothing;
