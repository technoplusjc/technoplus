# HANDOFF · Techno Plus

Actualizado: 2026-12-03

## Estado para continuar

- Fases 0–3: listas en modo local. El punto de control 1 fue aprobado.
- Fase 4: adaptador Supabase, schema/RLS, MFA TOTP, bucket privado y pruebas están preparados en código, pero aún no están aplicados ni probados en el proyecto del usuario.
- El panel requiere TOTP: si la cuenta aún no tiene factor, muestra un QR y activa MFA tras confirmar un código. El esquema exige nivel AAL2 para operaciones administrativas.
- Supabase no se pudo inspeccionar desde la conexión de esta sesión. No hay `SUPABASE_URL`, `.env`, clave service role ni URL/clave pública configuradas localmente. No usar claves secretas en el chat.
- Git local tiene commits anteriores. No existe remote `origin`; `gh` y Supabase CLI no están instalados. La integración GitHub disponible devolvió cero repositorios.
- No se desplegó el sitio. El chequeo `scripts/predeploy-check.mjs` bloquea el deploy si `demo` sigue activo o faltan URL/anon key.

## Trabajo hecho en esta continuación

- Admin: marcado `revisar_duplicado`, filtro y etiqueta solo visibles en el panel; 28 artículos agrupados en 12 títulos repetidos.
- Importador: descripciones neutrales basadas en el título y marcador de duplicados tanto para el JSON local como para carga a Supabase.
- Imágenes: WebP grande máx. 800 px y miniatura 400 px tanto en importación como en cargas desde el panel.
- Seguridad Supabase: bucket de imágenes privado; políticas de lectura limitan enlaces firmados a productos visibles y categorías visibles; las escrituras requieren admin.
- MFA: inscripción TOTP y desafío en login; RLS para el panel requiere JWT con `aal2`.
- Esquema: marcador de revisión y máximo de tres administradores.
- Datos locales viejos migran las nuevas propiedades desde `seed.json` sin borrar sus cambios de título, precios, categoría o imágenes.
- Despliegue: Netlify ejecuta una validación de producción que rechaza la configuración demo.
- Claves compatibles: frontend con `sb_publishable_...` o `anon` legacy; importador local con `sb_secret_...` o `service_role` legacy.

## Catálogo y reporte

- PDF fuente `../CATALOGO TECHNOPLUS  2026.pdf`, 50 páginas.
- 192 productos; 192 fotos, 0 sin precio, 0 sin imagen; 12 sin clasificar (ocultos al público); 28 marcados como duplicados.
- 384 imágenes WebP: miniaturas hasta 400 px y grandes hasta 800 px sin ampliar la imagen fuente.
- Ver [docs/reporte-importacion.md](docs/reporte-importacion.md).

## Ejecutar local

```powershell
python -m http.server 5055 --directory public
```

Tienda: `http://localhost:5055/` · Panel: `http://localhost:5055/gestion-tp-4f7c/`

Modo demo: correo `demo@technoplus.co`, contraseña `TechnoPlus2026`. Solo para desarrollo; localStorage no protege datos.

## Verificaciones realizadas

- Navegador: la tienda carga y el panel demo autentica. El filtro de duplicados devuelve 28 filas en el panel.
- JavaScript: todos los módulos pasan `node --check`.
- Python: `scripts/import_pdf.py` pasa compilación sintáctica.
- Datos: 192 productos, 28 marcas, descripciones no vacías; 384 WebP con dimensión máxima de 800 px.
- No se ha ejecutado `schema.sql` ni las pruebas RLS contra Supabase real: faltan los datos públicos del proyecto y el acceso a su SQL Editor.

## Faltantes para conexión real

1. Configurar `supabaseUrl` y la clave pública `anon` en `public/js/config.js`.
2. Aplicar `supabase/schema.sql` en el proyecto y probar `supabase/security_tests.sql`.
3. Crear el usuario `technoplusjc@gmail.com`, insertarlo en `admins` y completar TOTP desde el panel.
4. Crear `.env` local desde `.env.example`, añadir service role solo allí y migrar productos/fotos con `scripts/import_pdf.py --supabase`.
5. Conectar el remote de GitHub y subir commits. Hasta ahora no se indicó la URL del repositorio.
6. Probar móvil y flujo real, revisar checklist y esperar la palabra `publica` antes de desplegar.

La ruta secreta es solo una capa extra; la seguridad real está en Supabase Auth, MFA y RLS.
