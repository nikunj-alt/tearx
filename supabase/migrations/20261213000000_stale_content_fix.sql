-- Fix stale homepage price range and contact email in live site content.
-- Catalogue is six products at ₹25–₹199; site contact is tearx.hello@gmail.com.
insert into public.site_content (key, value)
values
  ('home_stat_3_value', '₹25–₹199'),
  ('contact_email', 'tearx.hello@gmail.com')
on conflict (key) do update
  set value = excluded.value,
      updated_at = now();
