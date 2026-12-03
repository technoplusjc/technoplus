# Techno Plus · Catálogo web + panel de gestión

Catálogo de productos importados con carrito y pedido por WhatsApp, más un panel privado para administrar productos, categorías, imágenes, ajustes y pedidos.

**Estado actual:** tienda y panel funcionales en modo demo; el adaptador, esquema y controles para Supabase están preparados. Este checkout todavía no tiene URL/clave de proyecto ni remote de GitHub.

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

3. Actualiza la regla de cabeceras en `netlify.toml`:

```toml
[[headers]]
  for = "/mi-ruta-nueva/*"
```

No publiques la ruta en redes sociales ni en el pie de página. La oscuridad de la ruta **no reemplaza** la seguridad: al conectar Supabase, el acceso real lo controlan Auth + RLS.

---

## 5. Publicar en Netlify

### Recomendado: desde Git

1. Sube el proyecto a GitHub (el `.gitignore` ya excluye `.env`, PDFs y temporales).
2. En Netlify: **Add new site → Import an existing project**.
3. Configuración:
   - **Build command:** `node scripts/predeploy-check.mjs` (solo comprueba que Supabase esté configurado y el modo demo apagado; no compila).
   - **Publish directory:** `public`.
   - Netlify leerá `netlify.toml`.
4. Deploy.

> Conecta el repositorio completo, no arrastres solo la carpeta `public`; así Netlify aplica `netlify.toml` (cabeceras de seguridad, CSP y rutas trampa).

### Después del deploy

- Actualiza el `canonical` de `public/index.html` con el dominio real.
- Verifica que `https://tu-dominio/` cargue y que `/gestion-tp-4f7c/` abra el login.
- Prueba que `/admin` y `/wp-admin` devuelvan la página 404.
- En Netlify → **Domain management**, agrega el dominio propio y fuerza HTTPS.

### Cabeceras incluidas

`netlify.toml` aplica:

- CSP restrictiva (permite Google Fonts, Supabase y `data:`/`blob:` para imágenes).
- `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` y `Permissions-Policy`.
- HSTS y `upgrade-insecure-requests`.
- `X-Robots-Tag: noindex` y `Cache-Control: no-store` para el panel.
- Redirecciones a 404 para `/admin`, `/login`, `/wp-admin` y similares.

Si luego agregas un dominio de imágenes distinto o un proveedor nuevo, actualiza la CSP en `netlify.toml`.

---

## 6. Siguiente paso: conectar Supabase

La base de datos ya está diseñada en `supabase/schema.sql` (tablas, RLS, bucket y función `create_order`). Guía detallada: [`docs/FASE-1-BASE-DE-DATOS.md`](docs/FASE-1-BASE-DE-DATOS.md).

Resumen:

1. Crea el proyecto en [supabase.com](https://supabase.com) (región São Paulo).
2. Ejecuta `supabase/schema.sql` en el SQL Editor.
3. Ejecuta `supabase/security_tests.sql` y confirma que las pruebas pasan.
4. Crea el usuario administrador en **Authentication → Users**.
5. Inserta su `user_id` en la tabla `admins`.
6. Activa MFA (TOTP) para ese usuario.
7. En Supabase abre **Connect** o **Settings → API Keys**. Copia la Project URL y una clave pública `sb_publishable_...` (o `anon` legacy) en `public/js/config.js`:

```js
supabaseUrl: 'https://tu-proyecto.supabase.co',
supabaseAnonKey: 'sb_publishable_...', // también acepta anon legacy
demo: false,
```

8. Importa el catálogo real a Supabase:

```powershell
$env:SUPABASE_URL = "https://tu-proyecto.supabase.co"
$env:SUPABASE_SECRET_KEY = "sb_secret_..."
python scripts/import_pdf.py --supabase
```

> La clave secreta (`sb_secret_...`, o `service_role` legacy) salta todas las políticas RLS. Úsala solo en `.env` local, nunca en el navegador, GitHub, Netlify ni el chat. Borra la variable al terminar:

```powershell
Remove-Item Env:SUPABASE_SECRET_KEY
```

9. Vuelve a desplegar y prueba login, creación de pedidos y lectura pública.

### Variables de entorno

`.env.example` documenta las variables para los scripts locales. El sitio web **no** lee `.env`; solo usa `public/js/config.js`, donde la URL y la clave pública (`sb_publishable_...` o `anon` legacy) son públicas por diseño. La seguridad real vive en RLS.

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
- Pendiente para producción: configurar Supabase, ejecutar y verificar las pruebas SQL, crear el admin real, confirmar TOTP, migrar productos e imágenes, conectar un remote GitHub y revisar la CSP final.
- Pendiente de contenido: revisar los 12 productos “Sin clasificar”, completar descripciones si se desea y confirmar el número de WhatsApp (`573108219618`).

