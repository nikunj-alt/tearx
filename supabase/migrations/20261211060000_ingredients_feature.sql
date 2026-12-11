-- Interactive 4-ingredients homepage card (replaces the removed weather
-- widget). Wording is the approved deck's ingredient table: role and
-- sourcing only, no invented quantities. Contact email and SMTP untouched.
insert into public.site_content (key, value) values
  ('home_ingredients_tag', 'How a piece is made'),
  ('home_ingredients_title', 'Four ingredients. That’s it.'),
  ('home_ingredients_subtitle', 'Discarded chai patti is the main ingredient — the rest make it usable.'),
  ('home_ingredients_role_label', 'Role in the mixture'),
  ('home_ingredients_sourcing_label', 'Sourcing'),
  ('home_ingredients_cta', 'Shop the pieces'),
  ('home_ingredient_1_name', 'Used Chai Patti'),
  ('home_ingredient_1_role', 'Primary raw material'),
  ('home_ingredient_1_sourcing', 'Collected from local tea vendors, restaurants and school canteens'),
  ('home_ingredient_2_name', 'Rice Flour'),
  ('home_ingredient_2_role', 'Binding component — helps hold the mixture together'),
  ('home_ingredient_2_sourcing', 'Purchased'),
  ('home_ingredient_3_name', 'Neem Leaves'),
  ('home_ingredient_3_role', 'Incorporated into our material'),
  ('home_ingredient_3_sourcing', 'Collected locally'),
  ('home_ingredient_4_name', 'Gond'),
  ('home_ingredient_4_role', 'Finishing layer after moulding and drying'),
  ('home_ingredient_4_sourcing', 'Applied for surface finish, firmness and slight shine')
on conflict (key) do update set value = excluded.value, updated_at = now();
