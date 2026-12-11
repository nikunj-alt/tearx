-- Nikunj's 3D chai 404 headline. Contact email and SMTP untouched.
insert into public.site_content (key, value) values
  ('not_found_title', 'THIS PAGE HAS RIPENED OVER TIME LIKE TEA LEAVES'),
  ('not_found_body', 'It steeped too long and drifted away. Your account and cart are unaffected — the chai, clearly, is still flowing.'),
  ('not_found_cta', 'Home')
on conflict (key) do update set value = excluded.value, updated_at = now();
