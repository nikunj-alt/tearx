-- COD payment method, deck-story prices (₹25–₹50), product photos, reviews.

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
-- Writes flow through the server API route (service_role bypasses RLS).

-- Prices matching the TeaRX deck story (₹25–₹50) and real product photos.
insert into public.ecobrew_products
  (slug, name, category, price, short_description, description, image, impact, in_stock, featured, related)
values
  ('leaf-coaster-set', 'Leaf Coaster Set', 'stationery', 25,
   'A set of four coasters, each one a single pressed leaf.',
   'Four coasters pressed from a single batch of dried tea leaves. They are light, heat-tolerant, and naturally matte.',
   '/products/leaf-coaster-set.jpg', '≈ 20 cups of chaipatti per set', true, true,
   '["spoon-bookmark", "leaf-notebook"]'::jsonb),
  ('spoon-bookmark', 'Spoon Bookmark', 'stationery', 25,
   'A slim bookmark with a tea-leaf edge.',
   'A thin, flexible bookmark made from hardened leaf composite, shaped like a chai spoon.',
   '/products/spoon-bookmark.jpg', '≈ 12 cups of chaipatti per bookmark', true, false,
   '["leaf-coaster-set", "leaf-notebook"]'::jsonb),
  ('leaf-notebook', 'Leaf Notebook', 'stationery', 35,
   'A notebook bound in tea-leaf composite covers.',
   'A lined notebook with hard covers made from pressed-leaf material and recycled paper inside.',
   '/products/leaf-notebook.jpg', '≈ 30 cups of chaipatti per cover', true, false,
   '["spoon-bookmark", "leaf-coaster-set"]'::jsonb),
  ('wall-leaf-tile', 'Wall Leaf Tile', 'decor', 35,
   'A decorative tile pressed with a real leaf imprint.',
   'A wall tile with the imprint of a single tea leaf pressed into its face.',
   '/products/wall-leaf-tile.jpg', '≈ 15 cups of chaipatti per tile', true, true,
   '["leaf-coaster-set", "leaf-pen-stand"]'::jsonb),
  ('leaf-pen-stand', 'Leaf Pen Stand', 'pen-stands', 40,
   'A desk pen stand turned from pressed tea-leaf composite.',
   'Spent chai leaves cleaned, dried, and pressed with a compostable binder into a sturdy pen stand.',
   '/products/leaf-pen-stand.jpg', '≈ 40 cups of chaipatti per stand', true, true,
   '["tea-cup-organiser", "leaf-coaster-set"]'::jsonb),
  ('tea-cup-organiser', 'Tea Cup Organiser', 'pen-stands', 40,
   'A two-tier organiser for a tidy, leaf-made desk.',
   'A compact two-tier organiser for stationery, phone, and small odds and ends.',
   '/products/tea-cup-organiser.jpg', '≈ 55 cups of chaipatti per organiser', true, false,
   '["leaf-pen-stand", "spoon-bookmark"]'::jsonb),
  ('tea-soil-pots', 'Tea-Soil Pots', 'decor', 50,
   'Tiny planters that return to the soil.',
   'Small planters made from leaf composite that break down over a season.',
   '/products/tea-soil-pots.jpg', '≈ 25 cups of chaipatti per pot', true, false,
   '["wall-leaf-tile", "leaf-coaster-set"]'::jsonb),
  ('mini-chair', 'Mini Chair', 'furniture', 50,
   'A child-sized chair, sculpted from tea-leaf board.',
   'A small, sturdy chair shaped from thick board of compressed tea leaves.',
   '/products/mini-chair.jpg', '≈ 200 cups of chaipatti per chair', true, true,
   '["mini-table", "leaf-pen-stand"]'::jsonb),
  ('mini-table', 'Mini Table', 'furniture', 50,
   'A low side table, leaf-made.',
   'A low side table of hardened leaf composite, sanded smooth and finished with natural wax.',
   '/products/mini-table.jpg', '≈ 240 cups of chaipatti per table', true, false,
   '["mini-chair", "leaf-pen-stand"]'::jsonb)
on conflict (slug) do update set
  price = excluded.price,
  image = excluded.image;
