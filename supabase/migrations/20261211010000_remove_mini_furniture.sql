-- Remove Mini Table and Mini Chair from the TeaRX catalog.
-- Past orders keep their own item snapshots in ecobrew_orders and are untouched.

delete from public.ecobrew_reviews
where product_slug in ('mini-table', 'mini-chair');

delete from public.ecobrew_products
where slug in ('mini-table', 'mini-chair');

-- Drop any dangling related-product references to the removed slugs.
update public.ecobrew_products
set related = coalesce(
  (
    select jsonb_agg(value)
    from jsonb_array_elements(related) as value
    where value #>> '{}' not in ('mini-table', 'mini-chair')
  ),
  '[]'::jsonb
)
where related ?| array['mini-table', 'mini-chair'];
