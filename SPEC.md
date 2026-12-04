PROYECTO" hasta el final), para que cualquier agente pueda continuar si te quedas sin contexto.
2. Crea y mantén HANDOFF.md: qué está hecho, qué falta, decisiones tomadas, cómo ejecutar y probar. Actualízalo al terminar cada fase.
3. Inicializa Git si no existe y haz commits pequeños con mensajes claros al terminar cada paso.

PROYECTO
Catálogo web de la empresa "Techno Plus" (con h; logo "JC Techno Plus"), importadores directos, para venta por mayor y por unidad en Colombia. Los clientes ven los productos, los agregan a un carrito y cierran el pedido por WhatsApp con un mensaje bien especificado. Hay un panel de administrador seguro. Todo con servicios GRATUITOS: Supabase (base de datos, login, imágenes) + Netlify (hosting) + GitHub (código). Aún NO tengo cuentas en Supabase, GitHub ni Netlify: las abriré cuando me lo indiques y tú me guías paso a paso.

DECISIONES DE NEGOCIO YA TOMADAS
- WhatsApp de pedidos: +57 300 254 0306 (botón de pedido, buscador sin resultados y pie).
- Administrador principal: technoplusjc@gmail.com. MFA (TOTP) obligatorio. Registro público deshabilitado. Hasta 3 admins en total.
- Ruta secreta del panel: usa la que ya esté en la variable ADMIN_BASE del proyecto; si no existe, usa /gestion-tp-4f7c/. NO usar /admin. Las rutas /admin, /login, /wp-admin devuelven 404.
- Precios del PDF = PRECIOS POR MAYOR. Precio por unidad inicial = precio mayor + 10%, redondeado hacia arriba a la centena (ej. 14.000 queda 15.400). Ambos editables en el admin; ese 10% solo es el valor inicial.
- NO mencionar IVA en ninguna parte del catálogo.
- El texto "CAJA X 100" (y similares de empaque) que traen varios productos del PDF se QUITA del nombre y de todo el catálogo.
- La referencia del producto (ej. ZS-8) se muestra y se puede buscar.
- Descripciones: genera una descripción breve, correcta y natural a partir del nombre del producto, SIN inventar medidas, materiales, capacidades ni especificaciones que no estén en el nombre. Totalmente editable en el admin.
- Imágenes: en el admin se pueden subir, reordenar y eliminar de 1 hasta 5 fotos por producto. Las del PDF miden ~500 px: no las amplíes; usa miniatura de 400 px y versión grande de hasta 800 px (WebP) y repórtalo.
- Productos repetidos del PDF: impórtalos TODOS y márcalos (campo "revisar_duplicado" visible solo en el admin, con filtro) para que yo los revise.
- Archivo fuente de productos: "CATALOGO TECHNOPLUS 2026.pdf" (50 páginas, ~192 productos con nombre, referencia, precio mayor e imagen; con capa de texto).
- Logo: la imagen del logo que ya está en el proyecto (assets/logo.png). Si no existe, pídeme que lo ponga en la carpeta (te diré el nombre exacto) y mientras tanto usa un marcador. No lo recolorees ni lo deformes. Si tiene fondo blanco, colócalo en una "pastilla" blanca de bordes muy redondeados con sombra suave y sutil resplandor rojo sobre el encabezado negro.

DISEÑO (premium, lujoso, tecnológico y dinámico)
- Colores corporativos: ROJO y NEGRO con algo de BLANCO. Variables CSS: negro #0A0A0A, carbón #16161A, gris oscuro #232329, rojo intenso #E10600, rojo brillante #FF3B30, rojo oscuro #8E0000, blanco #FFFFFF, plata #D9DCE1, gris texto #6B7280.
- Tipografías GRUESAS y brillantes con efecto 3D en títulos, encabezado, banner y precios: fuente display muy pesada (Anton, Bebas Neue o Poppins/Montserrat Black de Google Fonts, con respaldo), degradado metálico, sombras apiladas para volumen y un destello que cruza las letras cada pocos segundos. Textos largos en fuente limpia (Poppins/Inter).
- Fondo animado y dinámico, llamativo pero liviano: resplandores rojos grandes y difuminados que se desplazan lento, arcos o franjas de luz roja tipo neón que barren la pantalla de vez en cuando, puntos de luz sutiles flotando y leve parallax al hacer scroll.
- Microinteracciones: tarjetas que aparecen animadas al hacer scroll; elevación con brillo rojo al tocar o pasar el mouse; botón "Agregar" con pulso; el carrito rebota al agregar; el carrito es un panel que se desliza desde la derecha; esqueletos de carga.
- Rendimiento: animar solo transform y opacity, sin librerías de animación pesadas, pausar animaciones si la pestaña está oculta, reducir efectos en celulares de gama baja y respetar prefers-reduced-motion. Debe ser fluido en un celular básico.
- La mayoría de visitas son por CELULAR: mobile-first. Probar a 360, 390, 768 y 1280 px sin scroll horizontal accidental.

ESTRUCTURA DE LA PÁGINA PÚBLICA (orden exacto, de arriba hacia abajo)
a) ENCABEZADO fijo, fondo negro con detalles rojos y brillo: en celular, logo centrado y carrito a la derecha con contador animado; en computador, logo a la izquierda.
b) BUSCADOR, justo debajo del encabezado y ANTES del banner: grande, redondeado, fondo gris oscuro, ancho completo, con lupa y el texto "Buscar producto o referencia…". Totalmente funcional: busca mientras se escribe (debounce ~150 ms), sin distinguir mayúsculas ni tildes (normalizar NFD), por nombre, referencia y descripción, con varias palabras a la vez (todas deben coincidir), tolerancia a errores pequeños (distancia de edición 1 en palabras de 4+ letras; implementa tú el algoritmo, sin librerías externas), lista de sugerencias con miniatura, nombre y precios (máximo 6) que al tocarse abre el producto, Enter filtra la cuadrícula, resalta coincidencias, botón X para borrar, y si no hay resultados un mensaje amable con botón para preguntar por WhatsApp. Busca en todos los productos visibles sin importar la categoría activa.
c) BANNER DELGADO (aprox. 56 a 72 px en celular): rojo con degradado y negro, destellos que brillan, letras 3D brillantes. Rota 2 o 3 mensajes; iniciales: "IMPORTADORES DIRECTOS" y "LOS MEJORES PRECIOS PARA TU NEGOCIO O TIENDA". Nunca menciona cantidades mínimas. Textos editables desde el admin.
d) CATEGORÍAS: fila horizontal DESLIZABLE de izquierda a derecha (una sola línea, scroll táctil, scroll-snap, sin barra visible, desvanecido en los bordes, la categoría activa se centra sola; en computador: arrastrar con el mouse y flechas). Activa en rojo; las demás en píldora oscura con borde fino.
e) NOVEDADES: título "Novedades". Cada producto tiene un interruptor "Novedad": si hay marcados se muestran esos; si no hay ninguno, se muestran los 12 más recientes por fecha de creación.
f) TODOS LOS PRODUCTOS: cuadrícula debajo, con el nombre de la categoría activa como título; 24 por página o botón "Ver más"; lazy loading con width/height.
g) PIE: logo, "Techno Plus – Importadores directos" y botón de WhatsApp.

CATEGORÍAS (editables)
Orden inicial: Todos, Carro, Iluminación y proyectores, Hogar y cocina, Tecnología y audio, Salud y deporte, Belleza y cuidado, Bebé y mascotas, Juguetes y niños. Viven en la base de datos. En el admin se crean, renombran, reordenan, ocultan y eliminan (si se elimina una con productos, preguntar a qué categoría moverlos). "Todos" es fija.

PRODUCTOS Y TARJETAS
- Campos: id, título, referencia, descripción, categoría, precio_unidad, precio_mayor, hasta 5 imágenes ordenables, visible, novedad, revisar_duplicado, created_at, updated_at.
- Tarjeta (2 columnas en celular; 3 en tablet; 5 a 6 en computador): fondo blanco, bordes muy redondeados, sombra suave, foto cuadrada (object-fit contain), etiqueta roja "NUEVO" arriba a la derecha si es novedad, nombre en máximo 2 líneas, "Unidad $18.900" pequeño en gris, "Mayor $15.900" en rojo, negrita y más grande, botón rojo en píldora "Agregar". Las tarjetas NO muestran cantidades mínimas ni textos como "2+ unds".
- Detalle: en celular, hoja que sube desde abajo a casi pantalla completa; en computador, ventana central. Galería de 1 a 5 fotos (deslizable en celular, miniaturas y zoom en computador), título grande con la tipografía gruesa, descripción, precio unidad y precio mayor diferenciados, selector de cantidad (+/−) y "Agregar al carrito". Sin mencionar cantidades mínimas.
- Solo se muestran productos con visible = true; los ocultos (por ejemplo agotados) no se pueden ver ni consultar por el público.
- Formato de precios: pesos colombianos $50.000 (símbolo $, punto de miles, sin decimales, sin espacio). Una sola función formatCOP() para todo el proyecto.

REGLA DE PRECIOS (silenciosa)
Por cada producto del carrito: cantidad = 1, se cobra precio_unidad; cantidad >= 2, se cobra precio_mayor para TODAS las unidades de ese producto. NO se explica el umbral de 2 unidades en ningún texto público. En el carrito, cada ítem solo muestra una etiqueta "Precio unidad" o "Precio mayor", el precio aplicado y el subtotal. El carrito se guarda en localStorage (con try/catch); los precios definitivos se recalculan en el servidor al registrar el pedido.

PEDIDO POR WHATSAPP
Panel de carrito editable (cantidad, quitar) y formulario: nombre, teléfono (validar formato colombiano), ciudad, dirección y notas. El botón "Finalizar pedido por WhatsApp": 1) llama a una función RPC de Postgres SECURITY DEFINER llamada create_order que recibe ítems (id y cantidad) y datos del cliente, valida que los productos existan y estén visibles, recalcula precios con la regla anterior desde la base de datos, guarda en orders y order_items y devuelve el resumen real; 2) abre https://wa.me/573002540306?text=... (texto codificado) con este formato ordenado: PEDIDO – TECHNO PLUS / fecha y hora / DATOS DEL CLIENTE / PRODUCTOS (lista numerada: nombre, referencia, cantidad, precio aplicado [unidad o mayor], subtotal) / TOTAL / "Pedido sujeto a confirmación de disponibilidad y envío."; 3) vacía el carrito y muestra confirmación. Protección contra spam: límite de pedidos por minuto y campo honeypot.

PANEL DE ADMINISTRADOR (ruta secreta)
- Login con correo y contraseña (Supabase Auth), MFA TOTP, cierre de sesión por inactividad (30 min), límite de intentos fallidos y recuperación de contraseña por correo. Sin enlaces desde el sitio público, noindex y X-Robots-Tag.
- Productos: crear, editar y eliminar TODO (título, referencia, descripción, categoría, ambos precios, imágenes de 1 a 5: subir, reordenar, eliminar; al subir, el navegador genera miniatura 400 px y versión grande 800 px en WebP). Interruptores visible/oculto (agotados) y novedad. Buscador y filtros (categoría, visibles, ocultos, novedades, sin clasificar, a revisar por duplicado). Acciones masivas: ocultar, mostrar, mover de categoría, marcar novedad.
- Herramienta de precios masiva: aplicar un % de aumento o descuento a los productos seleccionados, al precio unidad y/o al mayor, con vista previa antes de confirmar.
- Categorías (crear, renombrar, reordenar, ocultar, eliminar), ajustes (textos del banner y número de WhatsApp) y pedidos recibidos.
- Diseño: limpio, oscuro, cómodo en celular y computador, con confirmación antes de borrar.

IMPORTACIÓN DEL PDF
Inspecciona el PDF con Python (PyMuPDF/pdfplumber): páginas, cómo están organizados los productos y asociación imagen ↔ nombre ↔ referencia ↔ precio por coordenadas. Si no puedes asociarlos con certeza, NO adivines: dímelo. Aplica las reglas de precios, quita "CAJA X 100", genera descripciones, asigna categoría automática por palabras clave del nombre (ej. ambientador/carro/auto/moto = Carro; luz/LED/proyector/lámpara = Iluminación y proyectores; cocina/hogar/organizador = Hogar y cocina; audífonos/parlante/cable/celular/smartwatch = Tecnología y audio; masajeador/deporte/salud = Salud y deporte; belleza/cuidado/cabello/maquillaje = Belleza y cuidado; bebé/mascota/perro/gato = Bebé y mascotas; juguete/niños = Juguetes y niños). Lo dudoso va a "Sin clasificar" (oculta al público, visible en el admin). Entrégame un reporte: total importado, productos con problemas (sin imagen, sin precio, precio dudoso), duplicados marcados, cuántos quedaron sin clasificar y 20 nombres raros o cortos para revisar.

SEGURIDAD (obligatorio)
- Row Level Security ACTIVO en todas las tablas y buckets. Lectura pública SOLO de productos visibles, categorías visibles y ajustes públicos. Escritura de productos, categorías, ajustes e imágenes solo para usuarios de la tabla admins (auth.uid()). Pedidos: el público no lee nada; solo se insertan vía create_order. Solo el admin lee pedidos.
- Sin secretos en el frontend ni en GitHub. .gitignore adecuado y .env.example. Revisa que no queden secretos en el repositorio.
- netlify.toml con encabezados: Content-Security-Policy estricta (mi dominio, Supabase, el CDN fijado de supabase-js y Google Fonts), X-Frame-Options DENY, X-Content-Type-Options nosniff, Referrer-Policy, Strict-Transport-Security y Permissions-Policy. 404 para /admin, /login, /wp-admin.
- Protección contra XSS (textContent o escape en todo texto de usuarios y productos, nunca innerHTML con datos), validación de imágenes (jpg/png/webp, máx. 5 MB antes de comprimir).
- Script de pruebas de seguridad que demuestre que un visitante SIN login: no puede leer pedidos, no puede ver productos ocultos, no puede crear/editar/borrar productos, categorías ni ajustes, y no puede subir archivos al storage.
- Aclara en el README que la ruta secreta es una capa extra y que la seguridad real está en el login, el MFA y las políticas RLS.

STACK
HTML5, CSS3 y JavaScript moderno (ES modules), SIN paso de compilación y sin frameworks pesados. @supabase/supabase-js desde un CDN con versión fija. Español de Colombia. GitHub Action gratuito con ping semanal (cron) a Supabase para que el proyecto gratuito no se pause. El enlace con Supabase va AL FINAL: hasta entonces usa una capa de datos con interfaz única (js/data/dataService.js) y dos adaptadores, "local" (JSON/localStorage, solo desarrollo, marcado claramente y que no se pueda publicar) y "supabase". Así conectar Supabase no obliga a reescribir nada.

FASES (avanza de una en una sin esperarme; DETENTE SOLO en los 4 puntos de control marcados)
Fase 0 – Auditoría: revisa toda la carpeta, corre el proyecto, y dame una tabla corta de qué existe y funciona, qué está incompleto o roto y qué falta. Crea SPEC.md, HANDOFF.md y el primer commit. Continúa sin esperar.
Fase 1 – Tienda pública en modo local: todo lo descrito arriba (encabezado, buscador, banner, categorías, Novedades, tarjetas, detalle, carrito, mensaje de WhatsApp), con datos de prueba. Probar a 360/390/768/1280 px.
Fase 2 – Importación del PDF a products.json e imágenes procesadas. PUNTO DE CONTROL 1: muéstrame el reporte de importación y espera mi aprobación.
Fase 3 – Panel de administrador en modo local (todas las funciones), usable en celular.
Fase 4 – Supabase: schema.sql (tablas, RLS, create_order, admins, buckets, categorías iniciales, ajustes), adaptador "supabase", Auth con MFA, y pruebas de seguridad. PUNTO DE CONTROL 2: aquí necesitas que yo abra la cuenta de Supabase; guíame clic por clic (crear proyecto, región, deshabilitar registros públicos, crear mi usuario technoplusjc@gmail.com, activar MFA, obtener URL y clave anon). Dime exactamente qué copiar y dónde.
Fase 5 – Migración: sube productos e imágenes a Supabase con un script que use la clave service_role solo en local; verifica conteos y que el público solo vea lo visible.
Fase 6 – Despliegue: guíame para crear GitHub y Netlify, subir el proyecto y conectar el sitio. PUNTO DE CONTROL 3: guía de cuentas (GitHub, Netlify). PUNTO DE CONTROL 4: antes de publicar, muéstrame la lista de verificación final (seguridad, móvil, buscador, carrito con 1 vs 2 o más unidades, mensaje de WhatsApp, panel y MFA) y espera mi "publica".
Al terminar entrega README y una guía corta, en lenguaje simple, de cómo yo uso el panel (agregar un producto, ocultar uno agotado, cambiar precios, editar categorías).

AHORA
Empieza ya con los primeros pasos obligatorios y la Fase 0, y sigue avanzando por las fases hasta el primer punto de control.

