 1 file changed, 5 insertions(+), 5 deletions(-)
-- ============================================================================
--  TECHNO PLUS · Pruebas de seguridad (Fase 1)
--
--  Qué hace: simula a un visitante SIN login (rol "anon") y a un usuario
--  logueado que NO es admin, e intenta leer y escribir donde no debe.
--  Al final imprime una tabla: OK = bloqueado como se esperaba.
--
--  CÓMO EJECUTARLO
--  1. Primero corre schema.sql.
--  2. Abre el SQL Editor de Supabase, pega TODO este archivo y pulsa "Run".
--  3. Lee la última tabla: todas las filas deben decir OK.
--     Si alguna dice FALLA, no sigas a la Fase 2 y avísame.
--
--  El script borra los productos y pedidos de prueba que crea.
--  El esquema auxiliar sec_test_run_a8f1c2 queda en la base solo para mostrarte el
--  resultado; puedes borrarlo con la línea comentada del final.
-- ============================================================================

begin;

drop schema if exists sec_test_run_a8f1c2 cascade;
create schema sec_test_run_a8f1c2;

create table if not exists sec_test_run_a8f1c2.results (
  n         integer generated always as identity,
  prueba    text not null,
  resultado text not null,
  detalle   text
);

-- ---------------------------------------------------------------------------
-- Utilidades de prueba (viven en sec_test_run_a8f1c2; se pueden borrar al final)
-- ---------------------------------------------------------------------------

-- Ejecuta una sentencia con un rol concreto y devuelve:
--   'ERR:<sqlstate>'  -> la base de datos la rechazó
--   'ROWS:<n>'        -> se ejecutó y afectó/devuelve n filas
create or replace function sec_test_run_a8f1c2.attempt(
  p_sql    text,
  p_role   text default 'anon',
  p_claims text default null
) returns text
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  v_result text;
  v_rows   integer;
begin
  execute format('set local role %I', p_role);
  if p_claims is not null then
    execute 'set local "request.jwt.claims" = ' || quote_literal(p_claims);
  end if;

  begin
    execute p_sql;
    get diagnostics v_rows = row_count;
    v_result := 'ROWS:' || v_rows;
  exception when others then
    v_result := 'ERR:' || sqlstate;
  end;

  execute 'reset role';
  execute 'reset "request.jwt.claims"';
  return v_result;
end;
$fn$;

-- Ejecuta una consulta con un rol concreto y devuelve su resultado como texto.
create or replace function sec_test_run_a8f1c2.scalar_as(
  p_sql  text,
  p_role text default 'anon'
) returns text
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  v_value text;
begin
  execute format('set local role %I', p_role);
  begin
    execute p_sql into v_value;
  exception when others then
    v_value := 'ERR:' || sqlstate;
  end;
  execute 'reset role';
  return coalesce(v_value, '');
end;
$fn$;

-- Llama a create_order como anónimo y devuelve el JSON (o 'ERR:<sqlstate>').
create or replace function sec_test_run_a8f1c2.order_as_anon(p_items jsonb, p_customer jsonb)
returns text
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  v_text text;
begin
  execute 'set local role anon';
  perform set_config('request.headers', '{"x-forwarded-for":"tp-sec-test-a8f1c2"}', true);
  begin
    execute format('select public.create_order(%L::jsonb, %L::jsonb)::text',
                   p_items::text, p_customer::text)
      into v_text;
  exception when others then
    v_text := 'ERR:' || sqlstate;
  end;
  execute 'reset role';
  return v_text;
end;
$fn$;

create or replace function sec_test_run_a8f1c2.expect(p_name text, p_ok boolean, p_detail text default '')
returns void
language sql
as $fn$
  insert into sec_test_run_a8f1c2.results (prueba, resultado, detalle)
  values (p_name, case when p_ok then 'OK' else 'FALLA' end, p_detail);
$fn$;

-- "Bloqueado" significa: error de permisos o cero filas afectadas.
create or replace function sec_test_run_a8f1c2.expect_blocked(p_name text, p_result text)
returns void
language plpgsql
as $fn$
begin
  perform sec_test_run_a8f1c2.expect(
    p_name,
    p_result = 'ROWS:0' or left(p_result, 3) = 'ERR',
    p_result
  );
end;
$fn$;

-- Las utilidades de prueba no deben ser ejecutables por el público.
revoke all on schema sec_test_run_a8f1c2 from public;
revoke all on all tables in schema sec_test_run_a8f1c2 from public;
revoke all on all functions in schema sec_test_run_a8f1c2 from public;

-- ---------------------------------------------------------------------------
-- Preparación: un producto visible y otro oculto
-- ---------------------------------------------------------------------------
delete from public.order_rate_limit where client_key = 'tp-sec-test-a8f1c2';

insert into public.products (id, title, reference, description, category_id,
                             price_unit, price_wholesale, visible, is_new)
values (
  'a8f1c2a1-4a44-4b36-9ff6-1c1111111111',
  'PRODUCTO DE PRUEBA VISIBLE',
  'TPSEC-A8F1-VIS',
  'Solo para pruebas de seguridad. Se borra al final.',
  (select id from public.categories where slug = 'carro'),
  20000, 15000, true, false
)
on conflict (id) do nothing;

insert into public.products (id, title, reference, description, category_id,
                             price_unit, price_wholesale, visible, is_new)
values (
  'a8f1c2a2-4a44-4b36-9ff6-1c2222222222',
  'PRODUCTO DE PRUEBA OCULTO',
  'TPSEC-A8F1-OCU',
  'Solo para pruebas de seguridad. Se borra al final.',
  (select id from public.categories where slug = 'carro'),
  30000, 25000, false, false
)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 1. Visitante anónimo: no puede escribir nada
-- ---------------------------------------------------------------------------
select sec_test_run_a8f1c2.expect_blocked('Anónimo NO puede crear productos',
  sec_test_run_a8f1c2.attempt($q$insert into public.products (title, reference, price_unit, price_wholesale)
                       values ('HACK', 'HACK-1', 1, 1)$q$));

select sec_test_run_a8f1c2.expect_blocked('Anónimo NO puede editar productos',
  sec_test_run_a8f1c2.attempt($q$update public.products set price_unit = 1
                       where reference = 'TPSEC-A8F1-VIS'$q$));

select sec_test_run_a8f1c2.expect_blocked('Anónimo NO puede borrar productos',
  sec_test_run_a8f1c2.attempt($q$delete from public.products
                       where reference = 'TPSEC-A8F1-VIS'$q$));

select sec_test_run_a8f1c2.expect_blocked('Anónimo NO puede crear categorías',
  sec_test_run_a8f1c2.attempt($q$insert into public.categories (name, slug) values ('HACK', 'hack')$q$));

select sec_test_run_a8f1c2.expect_blocked('Anónimo NO puede renombrar categorías',
  sec_test_run_a8f1c2.attempt($q$update public.categories set name = 'HACK' where slug = 'carro'$q$));

select sec_test_run_a8f1c2.expect_blocked('Anónimo NO puede borrar categorías',
  sec_test_run_a8f1c2.attempt($q$delete from public.categories where slug = 'carro'$q$));

select sec_test_run_a8f1c2.expect_blocked('Anónimo NO puede cambiar ajustes (WhatsApp / banner)',
  sec_test_run_a8f1c2.attempt($q$update public.settings set value = to_jsonb('3000000000'::text)
                       where key = 'whatsapp_number'$q$));

select sec_test_run_a8f1c2.expect_blocked('Anónimo NO puede insertar pedidos directamente',
  sec_test_run_a8f1c2.attempt($q$insert into public.orders (order_code, customer_name, customer_phone,
                         customer_city, customer_address, total)
                       values ('HACK-1', 'Hack', '3000000000', 'Bogotá', 'Calle 1', 1)$q$));

select sec_test_run_a8f1c2.expect_blocked('Anónimo NO puede subir archivos a Storage',
  sec_test_run_a8f1c2.attempt($q$insert into storage.objects (bucket_id, name)
                       values ('product-images', 'sec-test-a8f1c2/hack.webp')$q$));

select sec_test_run_a8f1c2.expect_blocked('Anónimo NO puede borrar archivos de Storage',
  sec_test_run_a8f1c2.attempt($q$delete from storage.objects
                       where bucket_id = 'product-images'$q$));

-- Lecturas privadas: deben devolver 0 filas o un error de permisos.
select sec_test_run_a8f1c2.expect('Anónimo NO puede leer pedidos',
  sec_test_run_a8f1c2.scalar_as('select count(*) from public.orders') in ('0', 'ERR:42501'),
  'valor: ' || sec_test_run_a8f1c2.scalar_as('select count(*) from public.orders'));

select sec_test_run_a8f1c2.expect('Anónimo NO puede leer la lista de administradores',
  sec_test_run_a8f1c2.scalar_as('select count(*) from public.admins') in ('0', 'ERR:42501'),
  'valor: ' || sec_test_run_a8f1c2.scalar_as('select count(*) from public.admins'));

-- ---------------------------------------------------------------------------
-- 2. Visitante anónimo: lectura pública correcta
-- ---------------------------------------------------------------------------
select sec_test_run_a8f1c2.expect('Público SÍ ve los productos visibles',
  sec_test_run_a8f1c2.scalar_as($q$select count(*) from public.products
                         where reference = 'TPSEC-A8F1-VIS'$q$) = '1',
  'esperado 1');

select sec_test_run_a8f1c2.expect('Público NO ve los productos ocultos',
  sec_test_run_a8f1c2.scalar_as($q$select count(*) from public.products
                         where reference = 'TPSEC-A8F1-OCU'$q$) = '0',
  'esperado 0');

select sec_test_run_a8f1c2.expect('Público NO ve la categoría "Sin clasificar"',
  sec_test_run_a8f1c2.scalar_as($q$select count(*) from public.categories
                         where slug = 'sin-clasificar'$q$) = '0',
  'esperado 0');

select sec_test_run_a8f1c2.expect('Público SÍ lee los ajustes públicos (banner)',
  sec_test_run_a8f1c2.scalar_as($q$select value ->> 0 from public.settings
                         where key = 'banner_messages'$q$) like 'IMPORTADORES%',
  'banner pública');

-- ---------------------------------------------------------------------------
-- 3. Usuario logueado que NO es admin: tampoco puede escribir
-- ---------------------------------------------------------------------------
select sec_test_run_a8f1c2.expect_blocked(
  'Usuario logueado (no admin) NO puede editar productos',
  sec_test_run_a8f1c2.attempt(
    $q$update public.products set price_unit = 1
        where reference = 'TPSEC-A8F1-VIS'$q$,
    'authenticated',
    '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated"}'
  )
);

-- ---------------------------------------------------------------------------
-- 4. create_order: precios recalculados en el servidor
-- ---------------------------------------------------------------------------
do $do$
declare
  v_text text;
  v1     jsonb := '{}'::jsonb;
  v2     jsonb := '{}'::jsonb;
  v3     jsonb := '{}'::jsonb;
  v4     jsonb := '{}'::jsonb;
  v5     jsonb := '{}'::jsonb;
  v_cust constant jsonb := jsonb_build_object(
    'name', 'Cliente Prueba Seguridad',
    'phone', '3009876543',
    'city', 'Bogotá',
    'address', 'Calle 1 # 2-3',
    'notes', 'Pedido de prueba, se borra automáticamente'
  );
begin
  -- 4.1 Una unidad -> precio unidad (20.000)
  v_text := sec_test_run_a8f1c2.order_as_anon(
    '[{"id":"a8f1c2a1-4a44-4b36-9ff6-1c1111111111","quantity":1}]'::jsonb, v_cust);
  if left(v_text, 1) = '{' then v1 := v_text::jsonb; end if;
  perform sec_test_run_a8f1c2.expect('create_order: 1 unidad cobra precio_unidad ($20.000)',
    v1 ->> 'total' = '20000' and v1 #>> '{items,0,price_type}' = 'unidad',
    left(v_text, 160));

  -- 4.2 Tres unidades -> precio mayor (15.000 x 3 = 45.000)
  v_text := sec_test_run_a8f1c2.order_as_anon(
    '[{"id":"a8f1c2a1-4a44-4b36-9ff6-1c1111111111","quantity":3}]'::jsonb, v_cust);
  if left(v_text, 1) = '{' then v2 := v_text::jsonb; end if;
  perform sec_test_run_a8f1c2.expect('create_order: 3 unidades cobran precio_mayor ($45.000)',
    v2 ->> 'total' = '45000' and v2 #>> '{items,0,price_type}' = 'mayor',
    left(v_text, 160));

  -- 4.3 El cliente intenta enviar precios -> se ignoran
  v_text := sec_test_run_a8f1c2.order_as_anon(
    '[{"id":"a8f1c2a1-4a44-4b36-9ff6-1c1111111111","quantity":1,
       "price_unit":1,"price":1,"subtotal":1}]'::jsonb, v_cust);
  if left(v_text, 1) = '{' then v3 := v_text::jsonb; end if;
  perform sec_test_run_a8f1c2.expect('create_order: ignora los precios enviados por el cliente',
    v3 ->> 'total' = '20000', left(v_text, 160));

  -- 4.4 Producto oculto -> rechazado
  v_text := sec_test_run_a8f1c2.order_as_anon(
    '[{"id":"a8f1c2a2-4a44-4b36-9ff6-1c2222222222","quantity":1}]'::jsonb, v_cust);
  if left(v_text, 1) = '{' then v4 := v_text::jsonb; end if;
  perform sec_test_run_a8f1c2.expect('create_order: rechaza productos ocultos',
    left(v_text, 3) = 'ERR', left(v_text, 120));

  -- 4.5 Honeypot lleno -> rechazado
  v_text := sec_test_run_a8f1c2.order_as_anon(
    '[{"id":"a8f1c2a1-4a44-4b36-9ff6-1c1111111111","quantity":1}]'::jsonb,
    v_cust || jsonb_build_object('website', 'http://spam.example'));
  if left(v_text, 1) = '{' then v5 := v_text::jsonb; end if;
  perform sec_test_run_a8f1c2.expect('create_order: rechaza el pedido si el honeypot viene lleno',
    left(v_text, 3) = 'ERR', left(v_text, 120));

  -- 4.6 Después de crear pedidos, el público sigue sin poder leerlos
  perform sec_test_run_a8f1c2.expect('Tras crear pedidos, el público NO puede leerlos',
    sec_test_run_a8f1c2.scalar_as('select count(*) from public.orders') in ('0', 'ERR:42501'),
    'esperado 0');
end;
$do$;

-- ---------------------------------------------------------------------------
-- 5. Limpieza
-- ---------------------------------------------------------------------------
delete from public.orders where customer_phone = '3009876543';
delete from public.products where reference in ('TPSEC-A8F1-VIS', 'TPSEC-A8F1-OCU');
delete from public.order_rate_limit where client_key = 'tp-sec-test-a8f1c2';
delete from storage.objects
 where bucket_id = 'product-images' and name = 'sec-test-a8f1c2/hack.webp';

-- ---------------------------------------------------------------------------
-- 6. Resultado
-- ---------------------------------------------------------------------------
select n,
       resultado,
       prueba,
       coalesce(detalle, '') as detalle
  from sec_test_run_a8f1c2.results
 order by n;

select count(*) filter (where resultado = 'OK')    as pruebas_ok,
       count(*) filter (where resultado = 'FALLA') as pruebas_fallidas,
       count(*)                                    as total
  from sec_test_run_a8f1c2.results;

-- Cuando ya hayas visto el resultado, puedes limpiar el esquema de pruebas.
-- (Opcional: descomenta la línea y ejecútala sola.)
-- drop schema sec_test_run_a8f1c2 cascade;

commit;

