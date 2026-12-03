-- ============================================================================
--  TECHNO PLUS · Esquema de base de datos (Fase 1)
--  Supabase / PostgreSQL 15+
--
--  CÓMO EJECUTARLO
--  1. Entra a supabase.com/dashboard -> tu proyecto -> "SQL Editor".
--  2. Pega TODO este archivo y pulsa "Run".
--  3. Al final debe decir "Success. No rows returned".
--     (Los SELECT de verificación muestran tablas aparte.)
--
--  El script es idempotente: se puede volver a correr sin perder datos.
--  NO contiene contraseñas ni claves de ningún tipo.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 0. Extensiones
-- ---------------------------------------------------------------------------
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. TABLAS
-- ---------------------------------------------------------------------------

-- 1.1 Administradores: solo quien esté aquí puede escribir en el catálogo.
--     Se llenan a mano (ver docs/FASE-1-BASE-DE-DATOS.md). No hay registro público.
create table if not exists public.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  full_name  text,
  created_at timestamptz not null default now()
);

create unique index if not exists admins_email_lower_key
  on public.admins (lower(btrim(email)));

create or replace function public.enforce_admin_limit()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $fn$
declare
  v_email text;
  v_count integer;
begin
  perform pg_advisory_xact_lock(746881402, 3);
  select lower(btrim(u.email)) into v_email from auth.users u where u.id = new.user_id;
  if v_email is null or v_email <> lower(btrim(new.email)) then
    raise exception 'El correo debe coincidir con la cuenta Auth seleccionada.' using errcode = '22023';
  end if;
  select count(*) into v_count from public.admins a where a.user_id <> new.user_id;
  if v_count >= 3 then
    raise exception 'El proyecto admite máximo tres administradores.' using errcode = '54000';
  end if;
  return new;
end;
$fn$;

revoke all on function public.enforce_admin_limit() from public, anon, authenticated;

drop trigger if exists admins_enforce_limit on public.admins;
create trigger admins_enforce_limit
  before insert or update of user_id, email on public.admins
  for each row execute function public.enforce_admin_limit();

comment on table public.admins is
  'Lista blanca de administradores. Sin filas aquí, nadie puede escribir en el catálogo.';

-- 1.2 Categorías. "Todos" es fija y vive solo en el frontend, no en la tabla.
create table if not exists public.categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  slug       text not null unique,
  sort_order integer not null default 0,
  visible    boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint categories_name_len check (char_length(btrim(name)) between 1 and 60)
);

create unique index if not exists categories_name_lower_key
  on public.categories (lower(btrim(name)));

create index if not exists categories_order_idx
  on public.categories (visible, sort_order);

-- 1.3 Productos. Precios en pesos colombianos enteros (sin decimales).
create table if not exists public.products (
  id              uuid primary key default gen_random_uuid(),
  title           text not null,
  reference       text,
  description     text,
  category_id     uuid references public.categories (id) on delete restrict,
  price_unit      integer not null default 0 check (price_unit >= 0),
  price_wholesale integer not null default 0 check (price_wholesale >= 0),
  visible         boolean not null default true,
  is_new          boolean not null default false,
  revisar_duplicado boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint products_title_len check (char_length(btrim(title)) between 1 and 160),
  constraint products_price_range check (price_unit <= 100000000 and price_wholesale <= 100000000)
);

create index if not exists products_public_idx
  on public.products (visible, created_at desc);
create index if not exists products_new_idx
  on public.products (visible, is_new, created_at desc);
create index if not exists products_category_idx
  on public.products (category_id);
create index if not exists products_reference_idx
  on public.products (lower(reference));

-- Compatible con proyectos que ya tengan la tabla creada.
alter table public.products add column if not exists revisar_duplicado boolean not null default false;

-- 1.4 Imágenes: máximo 5 por producto (se valida con trigger).
--     Cada fila guarda las dos versiones WebP: miniatura hasta 400 px y grande hasta 800 px.
create table if not exists public.product_images (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references public.products (id) on delete cascade,
  path_thumb  text not null,
  path_large  text not null,
  alt         text,
  sort_order  integer not null default 0 check (sort_order between 0 and 4),
  created_at  timestamptz not null default now()
);

create index if not exists product_images_product_idx
  on public.product_images (product_id, sort_order);

-- 1.5 Ajustes editables desde el panel (banner, WhatsApp, etc.).
--     is_public = true  -> el sitio público puede leerlo.
--     is_public = false -> solo administradores.
create table if not exists public.settings (
  key        text primary key,
  value      jsonb not null,
  is_public  boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 1.6 Pedidos. Solo se crean desde la función create_order (SECURITY DEFINER).
create table if not exists public.orders (
  id               uuid primary key default gen_random_uuid(),
  order_code       text not null unique,
  customer_name    text not null,
  customer_phone   text not null,
  customer_city    text not null,
  customer_address text not null,
  customer_notes   text,
  total            bigint not null check (total >= 0),
  status           text not null default 'nuevo'
                   check (status in ('nuevo', 'confirmado', 'enviado', 'entregado', 'cancelado')),
  created_at       timestamptz not null default now()
);

create index if not exists orders_created_idx on public.orders (created_at desc);

create table if not exists public.order_items (
  id                uuid primary key default gen_random_uuid(),
  order_id          uuid not null references public.orders (id) on delete cascade,
  product_id        uuid references public.products (id) on delete set null,
  product_title     text not null,
  product_reference text,
  quantity          integer not null check (quantity between 1 and 999),
  price_type        text not null check (price_type in ('unidad', 'mayor')),
  unit_price        integer not null check (unit_price >= 0),
  subtotal          bigint not null check (subtotal >= 0),
  created_at        timestamptz not null default now()
);

create index if not exists order_items_order_idx on public.order_items (order_id);

-- 1.7 Límite de pedidos por minuto (anti-spam). No la toca el público.
create table if not exists public.order_rate_limit (
  id         bigserial primary key,
  client_key text not null,
  created_at timestamptz not null default now()
);

create index if not exists order_rate_limit_key_idx
  on public.order_rate_limit (client_key, created_at desc);

-- ---------------------------------------------------------------------------
-- 2. FUNCIONES AUXILIARES
-- ---------------------------------------------------------------------------

-- 2.1 updated_at automático.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $fn$
begin
  new.updated_at := now();
  return new;
end;
$fn$;

drop trigger if exists trg_categories_touch on public.categories;
create trigger trg_categories_touch
  before update on public.categories
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_products_touch on public.products;
create trigger trg_products_touch
  before update on public.products
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_settings_touch on public.settings;
create trigger trg_settings_touch
  before update on public.settings
  for each row execute function public.touch_updated_at();

-- 2.2 ¿El usuario conectado está en la lista de administradores?
--     SECURITY DEFINER para poder leer public.admins desde las políticas RLS.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $fn$
  select exists (
    select 1 from public.admins a where a.user_id = auth.uid()
  );
$fn$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- 2.3 Máximo 5 imágenes por producto.
create or replace function public.enforce_max_five_images()
returns trigger
language plpgsql
as $fn$
declare
  v_count integer;
begin
  if tg_op = 'UPDATE' and new.product_id = old.product_id then
    return new;
  end if;

  select count(*) into v_count
    from public.product_images
   where product_id = new.product_id
     and (tg_op = 'INSERT' or id <> new.id);

  if v_count >= 5 then
    raise exception 'Un producto no puede tener más de 5 imágenes.'
      using errcode = '23514';
  end if;

  return new;
end;
$fn$;

drop trigger if exists trg_product_images_max on public.product_images;
create trigger trg_product_images_max
  before insert or update on public.product_images
  for each row execute function public.enforce_max_five_images();

-- ---------------------------------------------------------------------------
-- 3. PEDIDOS: función create_order (SECURITY DEFINER)
--    Valida datos, recalcula precios con la regla real y guarda el pedido.
--    Regla: cantidad = 1 -> precio_unidad | cantidad >= 2 -> precio_mayor
--    (aplica a TODAS las unidades de ese producto).
-- ---------------------------------------------------------------------------
create or replace function public.create_order(p_items jsonb, p_customer jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $fn$
declare
  v_client_key  text;
  v_prev_orders integer;
  v_row         record;
  v_product     public.products%rowtype;
  v_qty         integer;
  v_price       integer;
  v_price_type  text;
  v_subtotal    bigint;
  v_total       bigint := 0;
  v_order_id    uuid;
  v_code        text;
  v_name        text;
  v_phone       text;
  v_city        text;
  v_address     text;
  v_notes       text;
  v_items_out   jsonb := '[]'::jsonb;
begin
  -- 3.1 Forma básica del pedido
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'El pedido no contiene productos.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 50 then
    raise exception 'El pedido debe tener entre 1 y 50 productos.' using errcode = '22023';
  end if;
  if p_customer is null or jsonb_typeof(p_customer) <> 'object' then
    raise exception 'Faltan los datos del cliente.' using errcode = '22023';
  end if;

  -- 3.2 Honeypot: un humano nunca llena este campo oculto.
  if btrim(coalesce(p_customer ->> 'website', '')) <> '' then
    raise exception 'No se pudo procesar el pedido.' using errcode = '22023';
  end if;

  -- 3.3 Datos del cliente (validados también en el navegador)
  v_name    := btrim(coalesce(p_customer ->> 'name', ''));
  v_phone   := regexp_replace(coalesce(p_customer ->> 'phone', ''), '[^0-9]', '', 'g');
  v_city    := btrim(coalesce(p_customer ->> 'city', ''));
  v_address := btrim(coalesce(p_customer ->> 'address', ''));
  v_notes   := nullif(btrim(coalesce(p_customer ->> 'notes', '')), '');

  if char_length(v_name) < 3 or char_length(v_name) > 80 then
    raise exception 'Nombre inválido: escribe tu nombre completo.' using errcode = '22023';
  end if;
  if v_phone !~ '^(57)?3[0-9]{9}$' then
    raise exception 'Teléfono inválido: usa un celular colombiano de 10 dígitos.' using errcode = '22023';
  end if;
  if char_length(v_city) < 3 or char_length(v_city) > 60 then
    raise exception 'Ciudad inválida.' using errcode = '22023';
  end if;
  if char_length(v_address) < 5 or char_length(v_address) > 160 then
    raise exception 'Dirección inválida.' using errcode = '22023';
  end if;
  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'Las notas no pueden superar 500 caracteres.' using errcode = '22023';
  end if;

  -- 3.4 Límite anti-spam: 5 pedidos por minuto por IP.
  begin
    v_client_key := split_part(
      coalesce((current_setting('request.headers', true))::jsonb ->> 'x-forwarded-for', ''),
      ',', 1);
  exception when others then
    v_client_key := '';
  end;
  v_client_key := left(coalesce(nullif(btrim(v_client_key), ''), 'interno'), 80);

  select count(*) into v_prev_orders
    from public.order_rate_limit
   where client_key = v_client_key
     and created_at > now() - interval '1 minute';

  if v_prev_orders >= 5 then
    raise exception 'Demasiados pedidos en poco tiempo. Espera un minuto e intenta de nuevo.'
      using errcode = '54000';
  end if;

  insert into public.order_rate_limit (client_key) values (v_client_key);
  delete from public.order_rate_limit where created_at < now() - interval '2 days';

  -- 3.5 Productos: agrupa duplicados, valida visibilidad y recalcula precios
  for v_row in
    select (e ->> 'id') as product_id,
           sum(
             coalesce(
               nullif(regexp_replace(coalesce(e ->> 'quantity', '0'), '[^0-9]', '', 'g'), '')::integer,
               0)
           ) as quantity
      from jsonb_array_elements(p_items) as e
     group by (e ->> 'id')
  loop
    if v_row.product_id is null or v_row.product_id !~ '^[0-9a-fA-F-]{36}$' then
      raise exception 'Producto inválido en el pedido.' using errcode = '22023';
    end if;
    if v_row.quantity is null or v_row.quantity < 1 or v_row.quantity > 999 then
      raise exception 'Cantidad inválida en el pedido.' using errcode = '22023';
    end if;

    select * into v_product
      from public.products
     where id = v_row.product_id::uuid
       and visible = true;

    if not found then
      raise exception 'Un producto de tu pedido ya no está disponible.' using errcode = 'P0002';
    end if;

    if v_row.quantity = 1 then
      v_price      := v_product.price_unit;
      v_price_type := 'unidad';
    else
      v_price      := v_product.price_wholesale;
      v_price_type := 'mayor';
    end if;

    v_subtotal := v_price::bigint * v_row.quantity;
    v_total    := v_total + v_subtotal;

    v_items_out := v_items_out || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'title',       v_product.title,
        'reference',   v_product.reference,
        'quantity',    v_row.quantity,
        'price_type',  v_price_type,
        'unit_price',  v_price,
        'subtotal',    v_subtotal
      )
    );
  end loop;

  -- 3.6 Guardar pedido + ítems (misma transacción: o todo o nada)
  v_code := 'TP-'
           || to_char(now() at time zone 'America/Bogota', 'YYMMDD')
           || '-'
           || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.orders (
    order_code, customer_name, customer_phone, customer_city,
    customer_address, customer_notes, total
  ) values (
    v_code, v_name, v_phone, v_city, v_address, v_notes, v_total
  )
  returning id into v_order_id;

  insert into public.order_items (
    order_id, product_id, product_title, product_reference,
    quantity, price_type, unit_price, subtotal
  )
  select v_order_id,
         (e ->> 'product_id')::uuid,
         e ->> 'title',
         e ->> 'reference',
         (e ->> 'quantity')::integer,
         e ->> 'price_type',
         (e ->> 'unit_price')::integer,
         (e ->> 'subtotal')::bigint
    from jsonb_array_elements(v_items_out) as e;

  -- 3.7 Resumen real (es lo único que se muestra al cliente)
  return jsonb_build_object(
    'order_id',   v_order_id,
    'order_code', v_code,
    'created_at', now(),
    'customer', jsonb_build_object(
      'name',    v_name,
      'phone',   v_phone,
      'city',    v_city,
      'address', v_address,
      'notes',   v_notes
    ),
    'items', v_items_out,
    'total', v_total
  );
end;
$fn$;

revoke all on function public.create_order(jsonb, jsonb) from public;
grant execute on function public.create_order(jsonb, jsonb) to anon, authenticated;

-- El público no necesita (ni debe) tocar la tabla de límites.
revoke all on public.order_rate_limit from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------------
alter table public.admins          enable row level security;
alter table public.categories      enable row level security;
alter table public.products        enable row level security;
alter table public.product_images  enable row level security;
alter table public.settings        enable row level security;
alter table public.orders          enable row level security;
alter table public.order_items     enable row level security;
alter table public.order_rate_limit enable row level security;

-- 4.0 Permisos explícitos. RLS sigue siendo la que decide fila por fila;
--     esto solo garantiza que el rol tenga "la puerta" para intentarlo.
grant usage on schema public to anon, authenticated;

grant select on public.categories, public.products, public.product_images,
                public.settings
  to anon, authenticated;

grant select, insert, update, delete on public.categories, public.products,
                                        public.product_images, public.settings
  to authenticated;

grant select on public.admins, public.orders, public.order_items to authenticated;
grant update on public.orders to authenticated;

-- 4.1 admins: los admins pueden verse entre sí; nadie más.
drop policy if exists admins_read on public.admins;
create policy admins_read on public.admins
  for select to authenticated
  using (public.is_admin());

-- 4.2 categories
drop policy if exists categories_public_read on public.categories;
create policy categories_public_read on public.categories
  for select to anon, authenticated
  using (visible = true);

drop policy if exists categories_admin_all on public.categories;
create policy categories_admin_all on public.categories
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 4.3 products: el público solo ve visible = true.
drop policy if exists products_public_read on public.products;
create policy products_public_read on public.products
  for select to anon, authenticated
  using (
    visible = true
    and (category_id is null or exists (
      select 1 from public.categories c
       where c.id = products.category_id and c.visible = true
    ))
  );

drop policy if exists products_admin_all on public.products;
create policy products_admin_all on public.products
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 4.4 product_images: visibles solo si su producto es visible.
drop policy if exists product_images_public_read on public.product_images;
create policy product_images_public_read on public.product_images
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.products p
       where p.id = product_images.product_id
         and p.visible = true
         and (p.category_id is null or exists (
           select 1 from public.categories c
            where c.id = p.category_id and c.visible = true
         ))
    )
  );

drop policy if exists product_images_admin_all on public.product_images;
create policy product_images_admin_all on public.product_images
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Los cambios del panel solo se autorizan con sesión AAL2 (MFA verificado).
drop policy if exists categories_require_aal2 on public.categories;
create policy categories_require_aal2 on public.categories
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

drop policy if exists products_require_aal2 on public.products;
create policy products_require_aal2 on public.products
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

drop policy if exists product_images_require_aal2 on public.product_images;
create policy product_images_require_aal2 on public.product_images
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

drop policy if exists settings_require_aal2 on public.settings;
create policy settings_require_aal2 on public.settings
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

drop policy if exists orders_require_aal2 on public.orders;
create policy orders_require_aal2 on public.orders
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

drop policy if exists order_items_require_aal2 on public.order_items;
create policy order_items_require_aal2 on public.order_items
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

-- 4.5 settings: solo las claves marcadas como públicas se leen sin login.
drop policy if exists settings_public_read on public.settings;
create policy settings_public_read on public.settings
  for select to anon, authenticated
  using (is_public = true);

drop policy if exists settings_admin_all on public.settings;
create policy settings_admin_all on public.settings
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 4.6 orders / order_items: el público no lee nada. Solo el admin.
drop policy if exists orders_admin_read on public.orders;
create policy orders_admin_read on public.orders
  for select to authenticated
  using (public.is_admin());

drop policy if exists orders_admin_update on public.orders;
create policy orders_admin_update on public.orders
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists order_items_admin_read on public.order_items;
create policy order_items_admin_read on public.order_items
  for select to authenticated
  using (public.is_admin());

-- 4.7 order_rate_limit: sin políticas = solo la función (dueño) la toca.
--     (No se crea ninguna política a propósito.)

-- ---------------------------------------------------------------------------
-- 5. STORAGE: bucket público de imágenes, escritura solo para admins
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  false,
  5242880,                                              -- 5 MB por archivo
  array['image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do update
  set public             = false,
      file_size_limit    = 5242880,
      allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png'];

drop policy if exists product_images_storage_read on storage.objects;
drop policy if exists product_images_storage_public_read on storage.objects;
create policy product_images_storage_public_read on storage.objects
  for select to anon, authenticated
  using (
    bucket_id = 'product-images'
    and exists (
      select 1 from public.products p
       where p.id::text = (storage.foldername(name))[2]
         and p.visible = true
         and (p.category_id is null or exists (
           select 1 from public.categories c
            where c.id = p.category_id and c.visible = true
         ))
    )
  );

drop policy if exists product_images_storage_admin_read on storage.objects;
create policy product_images_storage_admin_read on storage.objects
  for select to authenticated
  using (bucket_id = 'product-images' and public.is_admin());

drop policy if exists product_images_storage_insert on storage.objects;
create policy product_images_storage_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-images' and public.is_admin());

drop policy if exists product_images_storage_update on storage.objects;
create policy product_images_storage_update on storage.objects
  for update to authenticated
  using (bucket_id = 'product-images' and public.is_admin())
  with check (bucket_id = 'product-images' and public.is_admin());

drop policy if exists product_images_storage_delete on storage.objects;
create policy product_images_storage_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-images' and public.is_admin());

drop policy if exists product_images_storage_require_aal2 on storage.objects;
create policy product_images_storage_require_aal2 on storage.objects
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

-- ---------------------------------------------------------------------------
-- 6. DATOS INICIALES (sin productos inventados)
-- ---------------------------------------------------------------------------

-- 6.1 Categorías en el orden pedido. "Sin clasificar" queda oculta al público.
insert into public.categories (name, slug, sort_order, visible) values
  ('Carro',                     'carro',                     1, true),
  ('Iluminación y proyectores', 'iluminacion-y-proyectores',  2, true),
  ('Hogar y cocina',            'hogar-y-cocina',             3, true),
  ('Tecnología y audio',        'tecnologia-y-audio',         4, true),
  ('Salud y deporte',           'salud-y-deporte',            5, true),
  ('Belleza y cuidado',         'belleza-y-cuidado',          6, true),
  ('Bebé y mascotas',           'bebe-y-mascotas',            7, true),
  ('Juguetes y niños',          'juguetes-y-ninos',           8, true),
  ('Sin clasificar',            'sin-clasificar',            99, false)
on conflict (slug) do nothing;

-- 6.2 Ajustes públicos mínimos.
insert into public.settings (key, value, is_public) values
  ('site_name',        to_jsonb('Techno Plus'::text),  true),
  ('whatsapp_number',  to_jsonb('573108219618'::text), true),
  ('banner_messages',  '["IMPORTADORES DIRECTOS",
                         "LOS MEJORES PRECIOS PARA TU NEGOCIO O TIENDA"]'::jsonb, true),
  ('banner_seconds',   to_jsonb(6),                    true)
on conflict (key) do nothing;

-- 6.3 Bloquea el acceso directo a la tabla de pedidos para el rol anónimo.
revoke all on public.orders from anon;
revoke all on public.order_items from anon;

commit;

-- ---------------------------------------------------------------------------
-- 7. VERIFICACIÓN RÁPIDA (solo lectura)
-- ---------------------------------------------------------------------------
select 'admins'          as tabla, count(*) as filas from public.admins
union all select 'categories',      count(*) from public.categories
union all select 'products',        count(*) from public.products
union all select 'product_images',  count(*) from public.product_images
union all select 'settings',        count(*) from public.settings
union all select 'orders',          count(*) from public.orders
union all select 'order_items',     count(*) from public.order_items
order by tabla;

select name, slug, sort_order, visible
  from public.categories
 order by sort_order;

