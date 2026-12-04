# Fase 1 · Base de datos y seguridad

**Estado:** terminada, pendiente de tu prueba en tu proyecto de Supabase.
**Archivos de esta fase:**

| Archivo | Para qué sirve |
|---|---|
| [supabase/schema.sql](../supabase/schema.sql) | Crea tablas, funciones, RLS, bucket de imágenes, categorías y ajustes. |
| [supabase/security_tests.sql](../supabase/security_tests.sql) | 23 pruebas automáticas que simulan un visitante sin login. |
| [.env.example](../.env.example) | Plantilla de variables para los scripts locales (Fase 4). |
| [.gitignore](../.gitignore) | Bloquea `.env`, claves y archivos pesados. |
| [.github/workflows/keep-alive.yml](../.github/workflows/keep-alive.yml) | Ping semanal a Supabase para que el plan gratuito no se pause. |

> **Actualización:** la tienda y el panel ya están construidos y funcionan en modo demo con `public/data/seed.json`. Esta guía cubre únicamente la base de datos y la seguridad que hay que activar en Supabase para pasar a producción. Ver también el [README](../README.md).

---

## 1. Qué quedó creado

### Tablas

| Tabla | Contenido | Quién la lee |
|---|---|---|
| `admins` | Lista blanca de administradores (`auth.uid()`). | Solo admins |
| `categories` | Categorías con orden y visibilidad. "Todos" es fija en el frontend. | Público: solo `visible = true` |
| `products` | Título, referencia, descripción, categoría, precios, visible, novedad. | Público: solo `visible = true` |
| `product_images` | Hasta 5 imágenes por producto (rutas WebP 400 px y 800 px). | Público: solo fotos de productos visibles y categorías visibles |
| `settings` | Ajustes por clave (`banner_messages`, `whatsapp_number`, …). | Público: solo `is_public = true` |
| `orders` / `order_items` | Pedidos y su detalle con precios congelados al momento de comprar. | Solo admins |
| `order_rate_limit` | Control anti-spam (5 pedidos por minuto por IP). | Nadie: solo la función |

### Función `create_order(p_items, p_customer)`

Es la única puerta para crear pedidos. Corre con `SECURITY DEFINER`, así que el público **no** necesita permiso de escritura en `orders`.

Hace, en este orden:

1. Valida el honeypot (`website` debe venir vacío).
2. Valida nombre, teléfono colombiano (`3XX XXX XXXX`, con o sin `57`), ciudad, dirección y notas.
3. Aplica el límite de 5 pedidos por minuto (por IP real, tomada de las cabeceras de la petición).
4. Agrupa productos repetidos y limita cantidades a 1–999.
5. Verifica que cada producto exista y esté `visible = true`.
6. **Recalcula los precios desde la base de datos** (nunca confía en el navegador): 1 unidad → `price_unit`; 2 o más → `price_wholesale` para todas las unidades.
7. Guarda `orders` + `order_items` en una sola transacción.
8. Devuelve el resumen real: `order_code`, cliente, ítems con `price_type` (`unidad`/`mayor`), subtotales y total.

Ejemplo de llamada desde el frontend (Fase 3):

```js
const { data, error } = await supabase.rpc('create_order', {
  p_items: [{ id: 'uuid-del-producto', quantity: 3 }],
  p_customer: { name, phone, city, address, notes, website: '' }
});
```

### Seguridad aplicada

- RLS activo en **todas** las tablas.
- Escritura de catálogo, ajustes e imágenes: solo `public.is_admin()` (consulta `admins` con `auth.uid()`).
- Lectura pública: productos visibles, categorías visibles, ajustes marcados públicos e imágenes de productos visibles.
- Pedidos: lectura solo admin; inserción solo por `create_order`. El rol `anon` no tiene ni `SELECT` sobre `orders`.
- Bucket `product-images`: lectura pública, escritura solo admin, máximo 5 MB y solo `webp/jpeg/png`.
- Categoría `Sin clasificar` creada con `visible = false` (existe para la importación de la Fase 4, invisible al público).

---

## 2. Cómo ejecutarlo (10 minutos)

Necesitas el proyecto creado en [supabase.com](https://supabase.com). Si aún no lo tienes, créalo ahora (plan Free, región `South America (São Paulo)` es la más cercana a Colombia).

1. **Esquema.** Supabase → **SQL Editor** → *New query* → pega todo `supabase/schema.sql` → **Run**.
   Debe responder `Success. No rows returned` y luego mostrar dos tablas de verificación: 9 categorías y los conteos en cero.
2. **Desactivar el registro público.** **Authentication** → **Sign In / Providers** (o *Settings* según la versión) → desactiva **Allow new users to sign up**. Sin esto, cualquiera podría crearse una cuenta (aunque sin estar en `admins` no podría escribir, es mejor cerrarlo).
3. **Crear el primer administrador.** **Authentication** → **Users** → **Add user** → *Create new user*:
   - correo real del administrador,
   - contraseña larga (mínimo 16 caracteres, generada con un gestor de contraseñas),
   - marca **Auto Confirm User**.
4. **Registrarlo en la lista blanca.** Copia el **UID** del usuario y ejecuta en el SQL Editor (cambia correo y UUID):

   ```sql
   insert into public.admins (user_id, email, full_name)
   values ('PEGA-AQUI-EL-UUID', 'correo@dominio.com', 'Nombre del administrador')
   on conflict (user_id) do nothing;
   ```

   Sin este paso el login funcionará pero el panel no podrá escribir nada. Es a propósito.
5. **Activar MFA (TOTP).** **Authentication** → **Multi-Factor Authentication** → activa **TOTP**. En la Fase 2 el panel pedirá el código de 6 dígitos al entrar.
6. **Guardar la URL y la clave pública.** Abre **Connect** o **Settings → API Keys**: copia la Project URL y una clave `sb_publishable_...` (o `anon` legacy). Irán en `js/config.js` (son públicas por diseño).
7. **Probar la seguridad.** Pega todo `supabase/security_tests.sql` en el SQL Editor → **Run**. Debes ver **23 filas en `OK`** y `pruebas_fallidas = 0`.
8. **Activar el ping semanal.** Cuando subas el proyecto a GitHub: **Settings** → **Secrets and variables** → **Actions** → *New repository secret*, y crea dos:
   - `SUPABASE_URL` = `https://tu-proyecto.supabase.co`
   - `SUPABASE_ANON_KEY` = la clave anon pública
   Luego entra a la pestaña **Actions** → *Supabase keep-alive* → **Run workflow** para probarlo. Corre todos los lunes a las 06:17 UTC.

> Si el paso 7 muestra alguna `FALLA`, no avances a la Fase 2: envíame la fila y el detalle.

### Qué hace exactamente `security_tests.sql`

Simula con `set local role anon` (el mismo rol que usa el sitio público) y comprueba:

1. No puede crear, editar ni borrar productos.
2. No puede crear, renombrar ni borrar categorías.
3. No puede cambiar ajustes (WhatsApp, banner).
4. No puede insertar pedidos directamente.
5. No puede leer pedidos ni la lista de admins.
6. No puede subir ni borrar archivos de Storage.
7. Sí ve productos visibles y ajustes públicos; no ve ocultos ni "Sin clasificar".
8. Un usuario logueado que no está en `admins` tampoco puede editar productos.
9. `create_order` cobra $20.000 por 1 unidad y $45.000 por 3 (precio mayor), ignora precios enviados por el cliente y rechaza productos ocultos y honeypots.
10. Después de comprar, el público sigue sin poder leer pedidos.

Al terminar borra los productos y pedidos de prueba. El esquema auxiliar `sec_test` queda solo con la tabla de resultados; puedes eliminarlo descomentando la última línea del archivo (`drop schema sec_test cascade;`).

---

## 3. Lista de comprobación manual

Las pruebas automáticas cubren la base de datos. Esta lista confirma lo mismo **desde fuera**, como lo haría un atacante. Ejecútala en PowerShell con tus datos reales (`<URL>` y `<ANON_KEY>` del paso 6).

```powershell
$url  = "https://TU-PROYECTO.supabase.co"
$anon = "TU_CLAVE_ANON"
```

| # | Qué probar | Comando / cómo | Resultado esperado |
|---|---|---|---|
| 1 | No ver productos ocultos | `curl.exe -s -H "apikey: $anon" "$url/rest/v1/products?select=title,visible"` | Solo productos con `visible: true`. Cero ocultos. |
| 2 | No leer pedidos | `curl.exe -s -H "apikey: $anon" "$url/rest/v1/orders?select=*"` | `[]` o `permission denied` (401). Nunca datos. |
| 3 | No leer admins | `curl.exe -s -H "apikey: $anon" "$url/rest/v1/admins?select=*"` | `[]` o 401. |
| 4 | No insertar producto | `curl.exe -s -X POST -H "apikey: $anon" -H "Authorization: Bearer $anon" -H "Content-Type: application/json" -d '{"title":"HACK","price_unit":1,"price_wholesale":1}' "$url/rest/v1/products"` | Error 401 `new row violates row-level security policy`. |
| 5 | No editar producto | `curl.exe -s -X PATCH -H "apikey: $anon" -H "Authorization: Bearer $anon" -H "Content-Type: application/json" -d '{"price_unit":1}' "$url/rest/v1/products?id=eq.<UUID>"` | `[]` (0 filas modificadas). Verifica luego que el precio no cambió. |
| 6 | No borrar producto | `curl.exe -s -X DELETE -H "apikey: $anon" -H "Authorization: Bearer $anon" "$url/rest/v1/products?id=eq.<UUID>"` | `[]`, y el producto sigue ahí. |
| 7 | No crear categoría | `curl.exe -s -X POST ... -d '{"name":"HACK","slug":"hack"}' "$url/rest/v1/categories"` | 401 RLS. |
| 8 | No cambiar ajustes | `curl.exe -s -X PATCH ... -d '{"value":"3000000000"}' "$url/rest/v1/settings?key=eq.whatsapp_number"` | `[]`. El número real no cambia. |
| 9 | No subir archivos | En la consola del navegador del sitio (Fase 3): `supabase.storage.from('product-images').upload('hack/x.webp', file)` | Error `new row violates row-level security policy`. |
| 10 | Sí crear un pedido | `create_order` desde el carrito (Fase 3) | Pedido en `orders` con total recalculado; el público sigue sin poder leerlo. |
| 11 | Login de admin | Panel, con el correo administrador | Entra, pide MFA y puede listar pedidos. |
| 12 | Login de usuario no admin | Crear un usuario temporal, **sin** ponerlo en `admins` | Entra (si el registro está abierto) pero no puede escribir; bórralo después. |

> El punto 12 solo aplica si en algún momento vuelves a habilitar el registro. Con el registro cerrado, el escenario real es "cuenta filtrada sin fila en `admins`".

---

## 3.1 Verificación hecha antes de entregarte la fase

El esquema y las 23 pruebas se corrieron de verdad en un **PostgreSQL 16** local con los roles y esquemas de Supabase simulados (`auth.uid()`, `storage.objects`, `anon`, `authenticated`):

- `schema.sql` ejecutado dos veces seguidas: sin errores, idempotente, 9 categorías y 4 ajustes.
- `security_tests.sql`: **23 OK / 0 FALLAS**.
- Comprobaciones extra: un administrador real (fila en `admins`) **sí** puede crear productos, subir rutas a Storage y leer pedidos; un usuario logueado sin fila en `admins` no puede; la sexta imagen de un producto se rechaza; 2 unidades cobran precio mayor; un teléfono inválido se rechaza; el sexto pedido en un minuto se bloquea con error `54000`; el público no ve imágenes de productos ocultos ni puede leer `order_rate_limit`.

La única diferencia con Supabase es el entorno, no el SQL: el proyecto real usa su propio `auth.uid()` y su Storage. Por eso el paso 7 de tu instalación es obligatorio.

## 4. Supuestos que usé (confírmalos o corrígelos; no bloquean nada)

No respondiste las 8 preguntas, así que apliqué el valor más seguro y lo dejé aislado para cambiarlo después:

| # | Tema | Valor aplicado ahora | Dónde se cambia |
|---|---|---|---|
| 1 | Ruta secreta del panel | `/gestion-tp-4f7c/` | una variable `ADMIN_BASE` en `js/config.js` (Fase 2) |
| 2 | WhatsApp | `573002540306` (pedidos, "preguntar" y pie) | tabla `settings` o panel → Ajustes |
| 3 | Referencia del producto | Se guarda, pero **el público no la ve** en tarjetas; sí en el detalle y en el mensaje de WhatsApp | Fase 3 (presentación) |
| 4 | `CAJA X 100` del PDF | Se ignora (la regla prohíbe hablar de cantidades) | Fase 4 |
| 5 | Duplicados del PDF | Se importan todos, se marcan 28 productos para revisión y se informa que son 12 grupos | Fase 2 |
| 6 | Imágenes de ~500 px | La "grande" se limita a 800 px sin ampliar la foto fuente y se informa en el reporte | Fase 2 |
| 7 | Descripciones | Texto neutral derivado del nombre, editable | Fase 2 |
| 8 | Logo | El archivo existente es `public/assets/logo.png`; se conserva sin deformarlo ni recolorearlo | Fase 1 |

Nada de esto impide avanzar: el esquema ya soporta todas las variantes.

---

## 5. Estado actual de implementación

- Tienda pública, carrito, checkout WhatsApp y panel administrativo están construidos para el modo local.
- El catálogo importado está en `public/data/seed.json`; en Supabase aún no se han migrado productos e imágenes.
- El SQL y las pruebas de seguridad están preparados, pero deben ejecutarse y verificarse en el proyecto Supabase del usuario.
- El bucket de imágenes se configura privado; el catálogo solicita enlaces firmados de corta duración para productos visibles.
- Git local está inicializado. El repositorio aún no tiene remote configurado.

---

## 6. Siguiente paso

Próximo paso: conectar el proyecto Supabase existente, ejecutar y verificar `schema.sql` y las pruebas de seguridad, crear el usuario administrador con MFA TOTP y migrar los productos. No compartas la clave `service_role` en el chat; se usará únicamente en un `.env` local ignorado por Git.

