# Techno Plus · Catálogo web + panel de gestión

Catálogo de productos importados con carrito y pedido por WhatsApp, más un panel privado para administrar productos, categorías, imágenes, ajustes y pedidos.

**Estado actual:** Supabase está conectado, el catálogo y el panel están activos y el WhatsApp del sitio usa `+57 300 254 0306`. El repositorio público está listo para importar en Vercel; falta vincularlo a una cuenta Vercel y registrar allí el dominio de producción en Supabase Auth.

---

## 1. Ver la demo

Desde la raíz del proyecto:

```powershell
python -m http.server 5055 --directory public
```

Abre:

| Sitio | URL |
|---|---|
| Tienda | http://localhost:5055/ |
| Panel | http://localhost:5055/gestion-tp-4f7c/ |

> Es obligatorio usar un servidor HTTP. Abrir `index.html` con doble clic (`file://`) no funciona porque el sitio usa módulos de JavaScript.

### Acceso al panel en modo demo

| Campo | Valor |
|---|---|
| Correo | `demo@technoplus.co` |
| Contraseña | `TechnoPlus2026` |

Estas credenciales solo existen en modo demo y se muestran en la pantalla de login. **No son seguras** y no deben usarse cuando el sitio esté conectado a Supabase.

### Datos de la demo

- 192 productos reales extraídos del catálogo PDF 2026.
- 384 imágenes WebP (miniatura + grande).
- 8 productos marcados como novedad.
- Los cambios del panel se guardan en `localStorage` de ese navegador.
- Claves usadas: `tp_demo_db_v1` (catálogo/pedidos), `tp_cart_v1` (carrito), `tp_admin_session` (sesión demo).
- Para reiniciar la demo: abre las herramientas del navegador → Application/Storage → borra los datos del sitio, o ejecuta en la consola:

```js
localStorage.removeItem('tp_demo_db_v1');
localStorage.removeItem('tp_cart_v1');
sessionStorage.removeItem('tp_admin_session');
location.reload();
```

---

## 2. Qué incluye

### Tienda

- Header fijo, buscador con sugerencias, banner rotativo y categorías deslizables.
- Sección **Novedades** y catálogo con carga progresiva.
- Búsqueda sin acentos, por varias palabras, tolerante a errores de escritura y con resaltado.
- Ficha de producto con galería, zoom y gestos táctiles.
- Carrito lateral y checkout validado.
- Regla de precios silenciosa:
  - **1 unidad** → precio unidad (`price_unit`).
  - **2 o más unidades** → precio mayor (`price_wholesale`) para todas las unidades de ese producto.
- Pedido guardado y mensaje de WhatsApp generado con el resumen.
- Diseño responsive probado en 360, 390, 768 y 1280 px, sin scroll horizontal.

### Panel privado

- Login con cierre por inactividad (30 minutos).
- Productos: crear, editar, ocultar/mostrar, marcar novedad, eliminar, buscar y filtrar.
- Acciones masivas: ocultar, mostrar, marcar/desmarcar novedad, mover de categoría y ajustar precios por porcentaje con vista previa.
- Imágenes: hasta 5 por producto, compresión a WebP, reordenar y eliminar.
- Filtro y marca administrativa para los 28 productos de títulos repetidos.
- En Supabase, el panel incluye inscripción TOTP y desafío MFA; el esquema requiere AAL2 para datos administrativos.
- Categorías: crear, renombrar, ocultar, reordenar y eliminar reasignando productos.
- Ajustes: nombre del sitio, WhatsApp y mensajes del banner.
- Pedidos: listado, detalle, cambio de estado y enlace para escribir al cliente.

### Precios

- Formato colombiano único mediante `formatCOP()`: `$50.000`.
- Precio del PDF = precio mayor.
- Precio unidad = precio mayor + 10 %, redondeado hacia arriba a la centena.
- Las referencias internas y códigos de caja **no se muestran** en la tienda.

---

## 3. Estructura

```text
TechnoPlus/
├─ public/                     # único directorio que se publica
│  ├─ index.html               # tienda
│  ├─ 404.html
│  ├─ gestion-tp-4f7c/         # panel privado (ruta configurable)
│  ├─ assets/                  # logo, favicon, imágenes de productos
│  ├─ css/
│  ├─ data/seed.json           # catálogo demo (192 productos)
│  └─ js/
│     ├─ config.js             # URL/claves de Supabase y ruta del panel
│     ├─ store.js              # lógica de la tienda
│     ├─ admin.js              # lógica del panel
│     ├─ cart.js               # carrito, validación y WhatsApp
│     └─ data/
│        ├─ dataService.js     # interfaz única y selección del adaptador
│        ├─ demo.js            # modo local de desarrollo
│        └─ supabase.js        # adaptador Supabase
├─ scripts/import_pdf.py       # importador del catálogo PDF
├─ supabase/schema.sql         # tablas, RLS, storage y create_order
├─ supabase/security_tests.sql # pruebas de seguridad
├─ docs/                       # guías de base de datos y reporte de importación
├─ netlify.toml                # publicación, cabeceras y rutas trampa
├─ .env.example                # variables para scripts locales
└─ README.md
```

---

## 4. Cambiar la ruta secreta del panel

La ruta actual es `public/gestion-tp-4f7c/`. Para cambiarla:

1. Renombra la carpeta dentro de `public/`.
2. Edita **solo** `adminBase` en `public/js/config.js`:

```js
adminBase: '/mi-ruta-nueva/',
```

3. Actualiza la regla de cabeceras en `vercel.json` y `netlify.toml`:

```toml
[[headers]]
  for = "/mi-ruta-nueva/*"
```

No publiques la ruta en redes sociales ni en el pie de página. La oscuridad de la ruta **no reemplaza** la seguridad: al conectar Supabase, el acceso real lo controlan Auth + RLS.

---

## 5. Publicar en Vercel

El archivo [`vercel.json`](vercel.json) deja configurados el preset estático **Other**, el chequeo de Supabase, la carpeta publicada (`public`), los encabezados de seguridad y la ruta del panel. No requiere instalación de dependencias ni compilación de frontend.

1. Abre [vercel.com/new](https://vercel.com/new) e inicia sesión.
2. Importa el repositorio público `technoplusjc/technoplus`.
3. Conserva la carpeta raíz y los valores de `vercel.json`; despliega la rama `main` como producción.
4. En **Settings → Environment Variables**, define `SITE_ORIGIN` con el dominio HTTPS asignado al proyecto, por ejemplo `https://tu-proyecto.vercel.app`, y vuelve a desplegar. Esto configura el canonical y el sitemap sin dejar un dominio de Netlify antiguo.
5. Copia el dominio final de Vercel y actualiza Supabase Auth (pasos debajo).

Al conectar GitHub, Vercel genera previews para otras ramas y despliegues de producción cuando se actualiza la rama de producción, normalmente `main` ([documentación de Git](https://vercel.com/docs/git)).

### Después del despliegue

- En Supabase → **Authentication → URL Configuration**, configura **Site URL** con el dominio Vercel y agrega `https://tu-proyecto.vercel.app/gestion-tp-4f7c/**` a **Redirect URLs**. Sustituye el dominio por el que Vercel asigne; conserva la URL local solo si la necesitas para desarrollo.
- Verifica `https://tu-proyecto.vercel.app/`, `/gestion-tp-4f7c/`, `/admin` y `/wp-admin`.
- Prueba recuperación de contraseña y MFA desde el dominio de producción.

### Configuración incluida

`vercel.json` aplica:

- CSP restrictiva (permite Google Fonts, Supabase y `data:`/`blob:` para imágenes).
- `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` y `Permissions-Policy`.
- HSTS y `upgrade-insecure-requests`.
- `X-Robots-Tag: noindex` y `Cache-Control: no-store` para el panel.
- Redirección de `/gestion-tp-4f7c` a la ruta con barra final. `/admin`, `/login` y `/wp-admin` no corresponden a archivos publicados y Vercel devuelve 404.

Si luego agregas un dominio de imágenes distinto o un proveedor nuevo, actualiza la CSP en `vercel.json`.

---

## 6. Supabase en producción

La base de datos ya está diseñada en `supabase/schema.sql` (tablas, RLS, bucket y función `create_order`). Guía detallada: [`docs/FASE-1-BASE-DE-DATOS.md`](docs/FASE-1-BASE-DE-DATOS.md).

El esquema y los datos ya están en el proyecto `fyuncairbjhwomtkwacq`. No vuelvas a ejecutar el SQL inicial ni a importar el catálogo. Después de obtener el dominio Vercel:

1. Ve a **Authentication → URL Configuration**.
2. Define **Site URL** como `https://tu-proyecto.vercel.app`.
3. En **Redirect URLs**, agrega `https://tu-proyecto.vercel.app/gestion-tp-4f7c/**`.
4. Guarda y prueba login con MFA y recuperación de contraseña.

### Variables de entorno

`.env.example` documenta las variables para los scripts locales. El sitio web **no** lee `.env`; solo usa `public/js/config.js`, donde la URL y la clave pública (`sb_publishable_...` o `anon` legacy) son públicas por diseño. La clave secreta solo se usa localmente para importar datos; nunca se agrega a Vercel. La seguridad real vive en RLS.

---

## 7. Regenerar el catálogo demo desde el PDF

Requiere Python 3. Instala dependencias con:

```powershell
python -m pip install -r requirements.txt
```

El archivo `.env` local debe contener `SUPABASE_URL` y `SUPABASE_SECRET_KEY` para importar a Supabase. Nunca se versiona.

```powershell
python scripts/import_pdf.py --demo
```

Genera:

- `public/data/seed.json`
- `public/assets/products/*.webp`
- `docs/reporte-importacion.md`

Para revisar sin escribir todo:

```powershell
python scripts/import_pdf.py --inspect --max 20
```

El reporte actual: 192 productos, 0 sin precio, 0 sin imagen y 12 en “Sin clasificar” (categoría oculta; se pueden reclasificar desde el panel).

---

## 8. Pruebas manuales recomendadas

1. Buscar `humi` y pulsar Enter; probar la X y una búsqueda sin resultados.
2. Agregar 1 unidad: debe mostrar **Precio unidad**.
3. Subir a 2 unidades: debe mostrar **Precio mayor** y recalcular el total.
4. Finalizar pedido con datos válidos: se abre WhatsApp con el resumen y el pedido aparece en **Pedidos** del panel.
5. Probar el panel en móvil: editar un producto, reordenar imágenes y guardar.
6. Revisar 360/390 px: sin scroll horizontal y con el aviso del carrito sin tapar el botón.
7. Si el navegador bloquea la ventana de WhatsApp, permitir ventanas emergentes para el sitio.

---

## 9. Notas de seguridad y pendientes

- El modo demo es solo para revisión: cualquiera con acceso al navegador puede modificar `localStorage`.
- Las credenciales demo están visibles en el login y en `config.js`; al pasar a Supabase deben eliminarse o ignorarse.
- La ruta secreta del panel reduce ruido de bots, pero la seguridad real es Supabase Auth + MFA + RLS + `create_order`.
- El bucket Supabase se configura privado y el catálogo crea enlaces de imagen firmados por una hora solo para productos visibles y categorías visibles. [Storage documenta que las descargas desde buckets públicos omiten el control RLS, mientras que los buckets privados aplican las políticas de acceso](https://supabase.com/docs/guides/storage/security/access-control).
- Pendiente para completar producción: importar el repositorio en Vercel, configurar `SITE_ORIGIN`, y actualizar las URL de Auth de Supabase con el dominio asignado. La CLI de Vercel de este entorno no tiene sesión autenticada.
- Pendiente de contenido: revisar los 12 productos “Sin clasificar” y completar descripciones si se desea. WhatsApp de pedidos: `+57 300 254 0306`.


