# HANDOFF · Techno Plus

Actualizado: 2026-12-03

## Estado actual

- Fases 0–5 terminadas: tienda, panel, esquema Supabase, catálogo e imágenes cargados.
- El esquema de `supabase/schema.sql` ya se aplicó al proyecto `fyuncairbjhwomtkwacq`.
- Se importaron 192 productos y 192 registros de imágenes. 180 productos son públicos; 12 están en la categoría oculta “Sin clasificar”. Hay 9 categorías (8 públicas) y 4 ajustes.
- La prueba de seguridad `supabase/security_tests.sql` devolvió 23 pruebas correctas y 0 fallidas.
- Verificación final de API: el público lee los productos/categorías/ajustes permitidos; la lectura de pedidos se bloquea; las imágenes privadas generan URL firmada y descargan HTTP 200.
- La tienda carga en `http://localhost:5055/`; el panel carga en `http://localhost:5055/gestion-tp-4f7c/`. `/admin`, `/login` y `/wp-admin` devuelven 404.
- El usuario `technoplusjc@gmail.com` aceptó la invitación, estableció contraseña y completó MFA; se verificó una sesión autenticada en el panel y acceso a pedidos/ajustes.
- Se permitió temporalmente `http://localhost:5055/gestion-tp-4f7c/**` para Auth local. El Site URL general sigue en `http://localhost:3000`; cambiarlo al dominio real de hosting y permitir la ruta del panel antes de publicar.
- No hay sesión/credencial ni sitio configurado en Netlify. El usuario rechazó el permiso de GitHub OAuth para compartir su correo con Netlify; el flujo se canceló. El repositorio sigue privado y sin publicación alternativa.
- GitHub Pages para este repositorio privado está bloqueado por el plan actual: Settings → Pages muestra “Upgrade or make this repository public to enable Pages”. El repo contiene el correo del administrador en `HANDOFF.md` y `SPEC.md`; `.env` y claves secretas no están versionadas. No volver público el repo sin autorización explícita.
- El sitio NO se ha publicado. La configuración de producción pasa la validación local, pero hace falta un proveedor de hosting autorizado y su dominio definitivo.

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

## Próximo paso: publicar

1. Conectar un proveedor de hosting autorizado a `technoplusjc/technoplus` o hacer el despliegue manual y verificar sus permisos.
2. Configurar el Site URL y redirect allow-list de Supabase con el dominio definitivo y probar recuperación de contraseña y MFA.
3. Ejecutar el checklist final; publicar únicamente tras instrucción explícita del usuario.

La ruta secreta es una capa extra; la seguridad real depende de Auth, MFA y las políticas RLS.
