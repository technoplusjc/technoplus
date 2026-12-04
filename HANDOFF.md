# HANDOFF · Techno Plus

Actualizado: 2026-12-03

## Estado de producción

- El repositorio `technoplusjc/technoplus` está **público** y su rama por defecto es `main`.
- La tienda usa Supabase en `fyuncairbjhwomtkwacq`; el catálogo tiene 192 productos y 192 imágenes. 180 productos son públicos; 12 están ocultos en “Sin clasificar”.
- El administrador `technoplusjc@gmail.com` completó la configuración de contraseña y MFA TOTP. El panel aplica Auth, MFA y RLS; la ruta `/gestion-tp-4f7c/` es solo una capa adicional.
- El número de WhatsApp usado por la tienda y el panel es `+57 300 254 0306`.
- El archivo `vercel.json` configura build estático, salida `public`, encabezados de seguridad y la redirección del panel. `scripts/generate-site-metadata.mjs` crea canonical y sitemap cuando Vercel expone `VERCEL_PROJECT_PRODUCTION_URL` o se configura `SITE_ORIGIN`.
- **Todavía no hay proyecto ni despliegue de Vercel.** La CLI está instalada, pero no tiene una sesión utilizable en este entorno. La importación del repo debe completarse en Vercel con la cuenta del usuario.
- Después de que Vercel asigne el dominio, falta configurar Supabase Auth → URL Configuration con el Site URL y el redirect `/gestion-tp-4f7c/**` de ese dominio; luego verificar acceso, recuperación de contraseña y MFA desde producción.

## GitHub

- Repositorio: `https://github.com/technoplusjc/technoplus` (público), rama de producción `main`.
- Esta copia local está en `master` y diverge de `origin/main`; no hacer un push de `master` sobre `main`. Los cambios previos a `main` se sincronizaron con el conector GitHub. Revisar y reconciliar las ramas antes de futuros pushes de Git.
- `.env` local está ignorado y no se debe subir. La clave publishable de Supabase en `public/js/config.js` es pública por diseño; no agregar claves `service_role`/secretas ni contraseñas al frontend o al repositorio.

## Catálogo y seguridad ya verificados

- Reporte de importación: `docs/reporte-importacion.md`.
- 192 productos, 192 imágenes, 0 sin imagen, 0 sin precio; 28 filas marcadas para revisar duplicados y 12 productos sin clasificar/ocultos.
- La prueba `supabase/security_tests.sql` devolvió 23 pruebas correctas y 0 fallidas. El público puede leer solo el catálogo permitido; no puede leer pedidos ni escribir datos administrativos.
- Las imágenes se sirven con URLs firmadas desde el bucket privado.
- La ruta secreta no sustituye Auth, MFA ni RLS.

## Ejecutar local

```powershell
python -m http.server 5055 --directory public
```

Tienda: `http://localhost:5055/` · panel: `http://localhost:5055/gestion-tp-4f7c/`.

Validación antes de desplegar:

```powershell
node scripts/predeploy-check.mjs
node --check public/js/config.js
node --check public/js/admin.js
```

El build de Vercel ejecuta la validación y publica `public`. Para canonical y sitemap, configura `SITE_ORIGIN` con el dominio HTTPS de producción en Vercel, o habilita las variables de sistema y usa `VERCEL_PROJECT_PRODUCTION_URL`.

## Próximos pasos de publicación

1. En `vercel.com/new`, importar `technoplusjc/technoplus` y desplegar desde la rama `main` con la configuración de `vercel.json`.
2. Registrar el dominio Vercel como Site URL y redirect permitido de Supabase Auth.
3. Probar tienda, panel con MFA, recuperación de contraseña, pedido a WhatsApp y rutas 404.

