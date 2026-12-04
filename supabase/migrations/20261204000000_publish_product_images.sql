-- Las fotos del catálogo son públicas; las escrituras siguen protegidas por RLS y MFA.
update storage.buckets
   set public = true,
       file_size_limit = 5242880,
       allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png']
 where id = 'product-images';
