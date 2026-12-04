# HANDOFF · Techno Plus

Actualizado: 2026-12-03

## Estado actual

- Fases 0–5 terminadas: tienda, panel, esquema Supabase, catálogo e imágenes cargados.
- El esquema de `supabase/schema.sql` ya se aplicó al proyecto `fyuncairbjhwomtkwacq`.
- Se importaron 192 productos y 192 registros de imágenes. 180 productos son públicos; 12 están en la categoría oculta “Sin clasificar”. Hay 9 categorías (8 públicas) y 4 ajustes.
- La prueba de seguridad `supabase/security_tests.sql` devolvió 23 pruebas correctas y 0 fallidas.
- Verificación final de API: el público lee los productos/categorías/ajustes permitidos; la lectura de pedidos se bloquea; las imágenes privadas generan URL firmada y descargan HTTP 200.
- La tienda carga en `http://localhost:5055/`; el panel carga en `http://localhost:5055/gestion-tp-4f7c/`. `/admin`, `/login` y `/wp-admin` devuelven 404.
- La tabla `admins` y Supabase Auth están vacíos. Falta crear la cuenta principal, añadirla a `admins` y enrolar/verificar TOTP. Hasta entonces el panel no puede iniciar sesión.
- URL Configuration de Auth aún tiene Site URL `http://localhost:3000` y ninguna redirección permitida. No enviar invitación hasta ajustar el destino (local `http://localhost:5055/gestion-tp-4f7c/` para pruebas o URL de producción después de publicar).
- El sitio NO se ha publicado. Esperar la palabra exacta `publica` antes de desplegar.

## Repositorio y secretos

- Repositorio privado: `technoplusjc/technoplus`, rama `main`; el esquema, importador y pruebas están sincronizados usando el conector de GitHub.
- La copia local usa la rama `master` y su estado estaba limpio al completar la verificación. El transporte nativo de Git no está autenticado en este entorno, así que los cambios remotos se enviaron por el conector.
- `.env` local está ignorado por Git. Contiene la URL y la clave secreta de Supabase para tareas administrativas; nunca mostrarla ni subirla. El frontend usa únicamente la clave publishable.
- La clave pública local del `.env` se corrigió para coincidir con `public/js/config.js`.
- Integración GitHub de Supabase no confirmó despliegue automático de migraciones. El esquema ya está aplicado manualmente; revisar “Deploy to production” en la integración si se quiere automatizar futuras migraciones.

## Catálogo

- Fuente: `../CATALOGO TECHNOPLUS  2026.pdf`.
- Reporte: `docs/reporte-importacion.md`.
- 192 productos, 192 imágenes, 0 sin imagen, 0 sin precio; 28 marcados para revisión por duplicado y 12 sin clasificar/ocultos.
- Se procesaron miniaturas WebP de hasta 400 px y originales grandes WebP de hasta 800 px sin ampliar la fuente.

## Ejecutar local

```powershell
python -m http.server 5055 --directory public
```

Tienda: `http://localhost:5055/` · Panel: `http://localhost:5055/gestion-tp-4f7c/`.

Para importar o corregir productos, instala `requirements.txt` y usa `python scripts/import_pdf.py --supabase`. La clave `SUPABASE_SECRET_KEY`/`SUPABASE_SERVICE_ROLE_KEY` vive solo en `.env` local.

## Próximo paso: activar la cuenta administradora

1. En Supabase Dashboard → Authentication → Users, crea/invita `technoplusjc@gmail.com` y confirma la cuenta.
2. Una vez creada, vincula su UUID y correo en `public.admins` siguiendo `docs/FASE-1-BASE-DE-DATOS.md`.
3. Abre `/gestion-tp-4f7c/`, inicia sesión, escanea el QR TOTP y confirma el código. Las políticas RLS requieren MFA verificado (AAL2) para cualquier cambio.
4. Revisa el checklist de publicación y espera `publica` antes de desplegar.

La ruta secreta es una capa extra; la seguridad real depende de Auth, MFA y las políticas RLS.
