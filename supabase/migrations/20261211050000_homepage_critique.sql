-- Homepage critique fixes: deck hero line, no SaaS/chapter copy.
-- Contact email and SMTP untouched.
insert into public.site_content (key, value) values
  ('hero_eyebrow', 'DON''T WASTE IT. TRANSFORM IT.'),
  ('hero_title', 'Turning Chai Waste'),
  ('hero_title_accent', 'Into Worth'),
  ('hero_cta_primary', 'Shop the pieces'),
  ('hero_cta_secondary', 'How it''s made'),
  ('header_search_placeholder', 'Search coasters, pen stands, pots...'),
  ('hero_scroll_label', 'Shop featured pieces'),
  ('home_bento_title', 'Made from used chai patti'),
  ('home_bento_subtitle', 'Small batches, four ingredients — chai patti, rice flour, neem and gond.'),
  ('home_range_tag', 'The Range'),
  ('home_method_tag', 'The Method'),
  ('home_story_tag', 'Our Story'),
  ('hero_subtitle', 'Coasters, pen stands, pots and decor handmade in small batches from used chai patti, rice flour, neem and gond.')
on conflict (key) do update set value = excluded.value, updated_at = now();

-- Weather widget and the old "with TeaRX" headline word are gone from the
-- site and the admin editor; drop their orphaned rows.
delete from public.site_content where key in ('home_weather_wet','home_weather_dry','hero_with_label');
