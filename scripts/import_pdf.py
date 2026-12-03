#!/usr/bin/env python3
"""
Techno Plus · Importación del catálogo PDF (Fase 4)
====================================================

Dos modos:

  python scripts/import_pdf.py --demo
      Genera data/seed.json + assets/products/*.webp para el modo DEMO
      (la tienda funciona sin Supabase). No necesita claves.

  python scripts/import_pdf.py --supabase
      Sube imágenes a Supabase Storage y crea los productos con la
      clave secreta. Requiere SUPABASE_URL y SUPABASE_SECRET_KEY
      (o SUPABASE_SERVICE_ROLE_KEY legacy) en .env. NUNCA en Git.

Opciones útiles:
  --pdf RUTA            PDF de entrada (por defecto el del escritorio)
  --max N               Procesa solo N productos (pruebas)
  --report RUTA         Ruta del reporte Markdown

Reglas de precios (sección 11 del brief):
  precio_mayor  = precio del PDF
  precio_unidad = ceil(precio_mayor * 1.10 / 100) * 100
"""

import argparse
import json
import os
import re
import sys
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

try:
    import pymupdf
except ImportError:  # pragma: no cover
    import fitz as pymupdf

from PIL import Image
from io import BytesIO

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PDF = ROOT.parent / "CATALOGO TECHNOPLUS  2026.pdf"

# ---------------------------------------------------------------------------
# Categorías: mismo orden y nombres que supabase/schema.sql
# ---------------------------------------------------------------------------
CATEGORIES = [
    ("carro", "Carro", 1, True),
    ("iluminacion-y-proyectores", "Iluminación y proyectores", 2, True),
    ("hogar-y-cocina", "Hogar y cocina", 3, True),
    ("tecnologia-y-audio", "Tecnología y audio", 4, True),
    ("salud-y-deporte", "Salud y deporte", 5, True),
    ("belleza-y-cuidado", "Belleza y cuidado", 6, True),
    ("bebe-y-mascotas", "Bebé y mascotas", 7, True),
    ("juguetes-y-ninos", "Juguetes y niños", 8, True),
    ("sin-clasificar", "Sin clasificar", 99, False),
]

# Palabras clave. El orden importa: la primera coincidencia gana.
SPECIAL = [
    (["carro control remoto", "carro de juguete", "perro robot"], "juguetes-y-ninos"),
    (["cepillo de mascota", "cepillo para mascota"], "bebe-y-mascotas"),
]

KEYWORDS = [
    ("carro", ["carro", "auto", "moto", "llanta", "vehiculo", "coche", "cargador de carro",
               "ambientador para carro", "timon", "retrovisor"]),
    ("iluminacion-y-proyectores", ["luz", "led", "proyector", "lampara", "domo", "neon",
                                   "foco", "tira led", "astronauta"]),
    ("hogar-y-cocina", ["cocina", "hogar", "organizador", "multiornizador", "multiorganizador",
                        "canasta", "zapatero", "perchero", "tendedero", "esquinero", "sofa",
                        "aire acondicionado", "almohada", "portacomida", "porta comida",
                        "crispetera", "exprimidor", "selladora", "hervidor", "donera",
                        "cafetera", "molde", "aspiradora", "humificador", "licuadora", "termo",
                        "plato", "cubierto", "vaso", "lavanderia", "ropa", "nevera",
                        "dispensador", "gancho", "estante", "basura", "olla", "sarten"]),
    ("tecnologia-y-audio", ["audifono", "airpods", "parlante", "cable", "celular", "smartwatch",
                            "reloj", "usb", "bluetooth", "bluetooht", "cargador", "power bank",
                            "mouse", "teclado", "camara", "selfie", "radio", "control remoto",
                            "microfono", "microno", "tripode", "monopod", "adaptador", "antena"]),
    ("salud-y-deporte", ["masajeador", "deporte", "salud", "banda elastica", "ejercicio",
                         "ejerecicio", "gimnasio", "pesas", "yoga", "termometro", "tensiometro",
                         "rodillera", "faja", "masaje", "fitness", "talonera", "guante",
                         "plantilla", "ortopedica"]),
    ("bebe-y-mascotas", ["bebe", "mascota", "perro", "gato", "biberon", "tetero", "cuna",
                         "comedero", "arenero", "panal", "paseador", "extractor", "leche",
                         "calentador de biberon"]),
    ("belleza-y-cuidado", ["belleza", "cuidado", "cabello", "maquillaje", "cepillo", "peine",
                           "plancha", "rizador", "secador", "unas", "facial", "crema",
                           "depilador", "afeitador", "brocha", "cosmetiquera", "geemy",
                           "tarro de orbis", "sobre de orbis"]),
    ("juguetes-y-ninos", ["juguete", "nino", "ninos", "burbuja", "pistola", "peluche", "domino",
                          "marcadores", "rompecabezas", "bloques", "muneca", "robot"]),
]

REF_RE = re.compile(r"^[A-Z0-9][A-Z0-9._/-]{1,15}$")
PRICE_RE = re.compile(r"\$\s*([\d\.\s]+)")
CODE_IN_TITLE_RE = re.compile(r"[\(\[]?\s*([A-Z]{1,4}[\s\-]?\d{1,4}[A-Z]?)\s*[\)\]]?$")


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFD", text)
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", text).strip().lower()


def classify(title: str) -> str:
    n = normalize(title)
    for words, slug in SPECIAL:
        for w in words:
            if re.search(r"\b" + re.escape(normalize(w)) + r"\b", n):
                return slug
    for slug, words in KEYWORDS:
        for w in words:
            if re.search(r"\b" + re.escape(normalize(w)) + r"\b", n):
                return slug
    return "sin-clasificar"


def parse_price(raw: str):
    digits = re.sub(r"[^\d]", "", raw or "")
    if not digits:
        return None
    value = int(digits)
    # Los precios del catálogo van de $3.000 a $300.000 aprox.
    if value < 500 or value > 50_000_000:
        return None
    return value


def price_unit_from_wholesale(wholesale: int) -> int:
    import math

    return int(math.ceil(wholesale * 1.10 / 100.0) * 100)


def slugify(text: str, max_len: int = 60) -> str:
    n = normalize(text)
    n = re.sub(r"[^a-z0-9]+", "-", n).strip("-")
    return n[:max_len].strip("-") or "producto"


# ---------------------------------------------------------------------------
# Extracción geométrica: cada fila = una imagen + su texto de la derecha
# ---------------------------------------------------------------------------
def page_rows(page):
    """Devuelve [(bbox_imagen, texto_fila)] asociando por posición vertical."""
    infos = [
        i for i in page.get_image_info(xrefs=True)
        if i["bbox"][0] < 245 and (i["bbox"][2] - i["bbox"][0]) > 55
        and (i["bbox"][3] - i["bbox"][1]) > 55
        and i["bbox"][1] > 40
    ]
    infos.sort(key=lambda i: i["bbox"][1])
    if not infos:
        return []

    words = page.get_text("words")  # x0,y0,x1,y1,word,block,line,word_no
    rows = []
    for idx, info in enumerate(infos):
        img = info["bbox"]
        top = 0 if idx == 0 else (infos[idx - 1]["bbox"][3] + img[1]) / 2
        bottom = page.rect.height if idx == len(infos) - 1 else (img[3] + infos[idx + 1]["bbox"][1]) / 2
        bucket = []
        for w in words:
            cy = (w[1] + w[3]) / 2
            if top - 2 <= cy <= bottom + 2 and w[0] > 230:
                bucket.append(w)
        rows.append((img, bucket, info))
    return rows


def assemble_row(words):
    """Agrupa las palabras en líneas y separa nombre / referencia / precio."""
    name_lines, right_lines = {}, {}
    for w in words:
        key = round(((w[1] + w[3]) / 2) / 4)
        target = right_lines if min(w[0], w[2]) >= 430 else name_lines
        target.setdefault(key, []).append(w)

    def join_lines(group):
        out = []
        for key in sorted(group):
            ws = sorted(group[key], key=lambda w: w[0])
            out.append(" ".join(w[4] for w in ws))
        return out

    name_parts, ref, price, caja = [], None, None, None

    for text in join_lines(right_lines):
        text = re.sub(r"\s+", " ", text).strip()
        if not text:
            continue
        if "CAJA" in text.upper():
            caja = text
        pm = PRICE_RE.search(text)
        if pm:
            price = parse_price(pm.group(1)) or price
        else:
            bare = re.fullmatch(r"([\d\.]{5,9})", text.strip())
            if bare:
                price = parse_price(bare.group(1)) or price

    for raw in join_lines(name_lines):
        text = re.sub(r"\s+", " ", raw).strip()
        if not text:
            continue
        if text.upper() in {"IMAGEN", "PRODUCTO", "CAJA"}:
            continue
        pm = PRICE_RE.search(text)
        if pm:
            price = parse_price(pm.group(1)) or price
            text = PRICE_RE.sub("", text).strip()
            if not text:
                continue

        # Línea corta y con pinta de código -> referencia
        token = re.sub(r"\s*-\s*", "-", text.upper())
        if (name_parts and REF_RE.fullmatch(token) and re.search(r"\d", token)):
            ref = ref or token
            continue
        name_parts.append(text)

    title = re.sub(r"\s+", " ", " ".join(name_parts)).strip(" -–—|")
    title = re.sub(r"\s+\$[\d\.]+", "", title).strip()
    # Une palabras repetidas por saltos de línea ("PARA PARA", "PROYECTOR PROYECTOR")
    title = re.sub(r"\b([A-ZÁÉÍÓÚÑ]{2,})\s+\1\b", r"\1", title)
    return title, ref, price, caja


def extract_products(pdf_path: Path, max_products=None):
    doc = pymupdf.open(pdf_path)
    products = []
    issues = []
    for pno in range(len(doc)):
        page = doc[pno]
        for img, words, info in page_rows(page):
            title, ref, price, caja = assemble_row(words)
            no_title = False
            if not title:
                if ref:
                    title = f"PRODUCTO {ref}"
                    no_title = True
                else:
                    continue
            if len(title) < 4:
                continue
            # Descarta encabezados de tabla
            if normalize(title) in {"imagen producto caja", "producto"}:
                continue
            # Código final dentro del título (p. ej. "PROYECTOR S1")
            if not ref:
                m = CODE_IN_TITLE_RE.search(title)
                if m and len(m.group(1)) <= 12:
                    ref = m.group(1).strip().upper()
            products.append({
                "page": pno + 1,
                "title": title,
                "reference": ref,
                "price_wholesale": price,
                "box": caja,
                "no_title": no_title,
                "image": info,
            })
            if max_products and len(products) >= max_products:
                return products, issues
    return products, issues


# ---------------------------------------------------------------------------
# Imágenes
# ---------------------------------------------------------------------------
def save_images(doc, product, out_dir: Path, slug: str):
    info = product["image"]
    xref = info.get("xref")
    if not xref:
        return None, None
    try:
        raw = doc.extract_image(xref)
        img = Image.open(BytesIO(raw["image"]))
    except Exception:
        return None, None
    img = img.convert("RGB")
    if img.width < 80 or img.height < 80:
        return None, None

    out_dir.mkdir(parents=True, exist_ok=True)
    thumb = img.copy()
    thumb.thumbnail((400, 400), Image.LANCZOS)
    thumb_path = out_dir / f"{slug}-t.webp"
    thumb.save(thumb_path, "WEBP", quality=82, method=6)

    large = img.copy()
    if large.width > 800 or large.height > 800:
        large.thumbnail((800, 800), Image.LANCZOS)
    large_path = out_dir / f"{slug}-l.webp"
    large.save(large_path, "WEBP", quality=86, method=6)

    return (
        f"/assets/products/{thumb_path.name}",
        f"/assets/products/{large_path.name}",
    )


# ---------------------------------------------------------------------------
# Modo demo: data/seed.json
# ---------------------------------------------------------------------------
def build_demo(pdf_path: Path, out_json: Path, max_products=None):
    doc = pymupdf.open(pdf_path)
    raw_products, _ = extract_products(pdf_path, max_products)
    now = datetime.now(timezone.utc).replace(microsecond=0)
    cat_rows = []
    for i, (slug, name, order, visible) in enumerate(CATEGORIES):
        cat_rows.append({
            "id": f"c0000000-0000-4000-8000-{i:012d}",
            "name": name,
            "slug": slug,
            "sort_order": order,
            "visible": visible,
        })
    cat_by_slug = {c["slug"]: c for c in cat_rows}

    products = []
    seen_slugs = {}
    report = {"missing_price": [], "missing_image": [], "short": [], "dups": {}, "sin_clasificar": []}

    for idx, row in enumerate(raw_products):
        slug = slugify(row["title"])
        if slug in seen_slugs:
            seen_slugs[slug] += 1
            slug = f"{slug}-{seen_slugs[slug]}"
        else:
            seen_slugs[slug] = 1

        thumb, large = save_images(doc, row, ROOT / "public" / "assets" / "products", slug)
        wholesale = row["price_wholesale"]
        if wholesale is None:
            report["missing_price"].append(row["title"])
            wholesale = 0
        if thumb is None:
            report["missing_image"].append(row["title"])

        cat_slug = classify(row["title"])
        if cat_slug == "sin-clasificar":
            report["sin_clasificar"].append(row["title"])

        created = now.isoformat().replace("+00:00", "Z")
        products.append({
            "id": f"p{idx + 1:07d}-0000-4000-8000-000000000000",
            "title": row["title"],
            "reference": row["reference"],
            "description": f"Artículo: {row['title'].strip().rstrip('.')}.",
            "category_id": cat_by_slug[cat_slug]["id"],
            "price_unit": price_unit_from_wholesale(wholesale),
            "price_wholesale": wholesale,
            "visible": True,
            "is_new": False,
            "revisar_duplicado": False,
            "created_at": created,
            "updated_at": created,
            "images": ([{
                "path_thumb": thumb,
                "path_large": large,
                "alt": row["title"],
                "sort_order": 0,
            }] if thumb else []),
            "_page": row["page"],
            "_box": row["box"],
        })
        report["dups"].setdefault(normalize(row["title"]), []).append(idx)

    # Novedades: los 8 primeros productos con imagen (el admin los ajusta luego)
    with_img = [p for p in products if p["images"]]
    for p in with_img[:8]:
        p["is_new"] = True

    seed = {
        "version": 1,
        "generated_at": now.isoformat().replace("+00:00", "Z"),
        "categories": cat_rows,
        "products": products,
        "settings": {
            "site_name": "Techno Plus",
            "whatsapp_number": "573108219618",
            "banner_messages": [
                "IMPORTADORES DIRECTOS",
                "LOS MEJORES PRECIOS PARA TU NEGOCIO O TIENDA",
            ],
            "banner_seconds": 6,
        },
    }
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(seed, ensure_ascii=False, indent=1), encoding="utf-8")

    # Reporte
    import statistics

    lengths = sorted(products, key=lambda p: len(p["title"]))
    report["short"] = [(p["title"], len(p["title"])) for p in lengths[:20]]
    dups = {k: [products[i]["title"] for i in v] for k, v in report["dups"].items() if len(v) > 1}
    duplicate_titles = set(dups)
    for product in products:
        product["revisar_duplicado"] = normalize(product["title"]) in duplicate_titles
        # Descripción neutra derivada del nombre; no agrega medidas ni funciones.
        product["description"] = f"Artículo: {product['title'].strip().rstrip('.')}."
    report["dups"] = dups
    # Reescribir tras completar las marcas y descripciones calculadas.
    out_json.write_text(json.dumps(seed, ensure_ascii=False, indent=1), encoding="utf-8")

    md = []
    md.append("# Reporte de importación · Catálogo Techno Plus\n")
    md.append(f"Generado: {now.isoformat()}\n")
    md.append(f"- PDF: `{pdf_path.name}` ({len(doc)} páginas)")
    md.append(f"- Productos importados: **{len(products)}**")
    md.append(f"- Con imagen: **{len(products) - len(report['missing_image'])}**")
    md.append(f"- Sin precio: **{len(report['missing_price'])}**")
    md.append(f"- En 'Sin clasificar': **{len(report['sin_clasificar'])}**")
    md.append(f"- Títulos duplicados (mismo nombre): **{len(dups)}** grupos\n")

    md.append("## Sin precio\n")
    md.append("\n".join(f"- {t}" for t in report["missing_price"]) or "- Ninguno.")
    md.append("\n\n## Sin imagen\n")
    md.append("\n".join(f"- {t}" for t in report["missing_image"]) or "- Ninguno.")
    md.append("\n\n## Sin clasificar (revisar en el admin)\n")
    md.append("\n".join(f"- {t}" for t in report["sin_clasificar"]) or "- Ninguno.")
    md.append("\n\n## Grupos con el mismo nombre (posibles variantes)\n")
    for k, titles in list(dups.items())[:40]:
        md.append(f"- **{titles[0]}** → {len(titles)} referencias")
    md.append("\n\n## 20 nombres más cortos / raros\n")
    for t, n in report["short"]:
        md.append(f"- ({n}) {t}")
    md.append("\n\n## Nota sobre imágenes\n")
    md.append("Las imágenes incrustadas del PDF miden entre ~215 y ~540 px de lado. "
              "La versión 'grande' se guarda a su tamaño original (máximo 800 px) para no "
              "inventar detalle; la miniatura de 400 px es nítida. Si consigues las fotos "
              "originales, vuelve a correr el script apuntando a esa carpeta.\n")
    (ROOT / "docs" / "reporte-importacion.md").write_text("\n".join(md), encoding="utf-8")

    print(f"OK · {len(products)} productos -> {out_json}")
    print(f"   sin precio: {len(report['missing_price'])} | sin imagen: {len(report['missing_image'])}"
          f" | sin clasificar: {len(report['sin_clasificar'])} | duplicados: {len(dups)}")
    return seed


# ---------------------------------------------------------------------------
# Modo Supabase (requiere service_role SOLO en la máquina local)
# ---------------------------------------------------------------------------
def build_supabase(pdf_path: Path, max_products=None):
    # Confía en el almacén de certificados del sistema (incluye certificados
    # corporativos instalados en Windows); nunca desactiva la validación TLS.
    import truststore
    truststore.inject_into_ssl()
    import requests
    from collections import Counter

    url = os.environ.get("SUPABASE_URL", "").rstrip("/")
    key = (os.environ.get("SUPABASE_SECRET_KEY")
           or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
           or os.environ.get("SUPABASE_SERVICE_KEY", ""))
    if not url or not key:
        sys.exit("Faltan SUPABASE_URL y SUPABASE_SECRET_KEY (o la clave service_role legacy) en .env.")

    doc = pymupdf.open(pdf_path)
    rows, _ = extract_products(pdf_path, max_products)
    duplicate_counts = Counter(normalize(row["title"]) for row in rows)

    # Categorías existentes
    r = requests.get(f"{url}/rest/v1/categories?select=id,slug", headers={
        "apikey": key, "Authorization": f"Bearer {key}"}, timeout=30)
    r.raise_for_status()
    cats = {c["slug"]: c["id"] for c in r.json()}
    missing = [c[0] for c in CATEGORIES if c[0] not in cats]
    if missing:
        sys.exit(f"Faltan categorías en la base ({', '.join(missing)}). Corre schema.sql primero.")

    created, failed = 0, []
    seen_slugs = {}
    for idx, row in enumerate(rows):
        slug = slugify(row["title"])
        seen_slugs[slug] = seen_slugs.get(slug, 0) + 1
        if seen_slugs[slug] > 1:
            slug = f"{slug}-{seen_slugs[slug]}"
        thumb, large = save_images(doc, row, ROOT / "public" / "assets" / "products", slug)
        wholesale = row["price_wholesale"] or 0
        payload = {
            "title": row["title"],
            "reference": row["reference"],
            "description": f"Artículo: {row['title'].strip().rstrip('.')}.",
            "category_id": cats[classify(row["title"])],
            "price_unit": price_unit_from_wholesale(wholesale),
            "price_wholesale": wholesale,
            "visible": True,
            "is_new": idx < 8,
            "revisar_duplicado": duplicate_counts[normalize(row["title"])] > 1,
        }
        h = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json",
             "Prefer": "return=representation"}
        pr = requests.post(f"{url}/rest/v1/products", headers=h, json=payload, timeout=30)
        if pr.status_code >= 300:
            failed.append((row["title"], pr.text[:120]))
            continue
        product_id = pr.json()[0]["id"]

        uploaded_paths = []
        image_error = None
        for path, kind in [(thumb, "thumb"), (large, "large")]:
            if not path:
                image_error = "no se generó una de las imágenes"
                break
            local = ROOT / "public" / path.lstrip("/\\")
            if not local.is_file():
                image_error = f"no existe el archivo local {local.name}"
                break
            storage_path = f"products/{product_id}/{kind}.webp"
            with open(local, "rb") as fh:
                up = requests.post(
                    f"{url}/storage/v1/object/product-images/{storage_path}",
                    headers={"apikey": key, "Authorization": f"Bearer {key}",
                             "Content-Type": "image/webp", "x-upsert": "true"},
                    data=fh.read(), timeout=60)
            if up.status_code >= 300:
                image_error = "storage: " + up.text[:120]
                break
            uploaded_paths.append(storage_path)

        if image_error:
            for storage_path in uploaded_paths:
                requests.delete(f"{url}/storage/v1/object/product-images/{storage_path}",
                                headers=h, timeout=30)
            requests.delete(f"{url}/rest/v1/products?id=eq.{product_id}",
                            headers=h, timeout=30)
            failed.append((row["title"], image_error))
            continue

        image_response = requests.post(f"{url}/rest/v1/product_images", headers=h, json={
            "product_id": product_id,
            "path_thumb": f"products/{product_id}/thumb.webp",
            "path_large": f"products/{product_id}/large.webp",
            "alt": row["title"], "sort_order": 0,
        }, timeout=30)
        if image_response.status_code >= 300:
            for storage_path in uploaded_paths:
                requests.delete(f"{url}/storage/v1/object/product-images/{storage_path}",
                                headers=h, timeout=30)
            requests.delete(f"{url}/rest/v1/products?id=eq.{product_id}",
                            headers=h, timeout=30)
            failed.append((row["title"], "product_images: " + image_response.text[:120]))
            continue
        created += 1
        if created % 20 == 0:
            print(f"  ... {created}/{len(rows)}")

    print(f"OK · {created} productos creados, {len(failed)} con problemas")
    for t, e in failed[:20]:
        print("  -", t, e)


def load_env_file():
    """Lee .env de la raíz sin dependencias externas (no sobreescribe el entorno)."""
    env_path = ROOT / ".env"
    if not env_path.exists():
        return
    for raw in env_path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


def main():
    load_env_file()
    ap = argparse.ArgumentParser()
    ap.add_argument("--pdf", default=str(DEFAULT_PDF))
    ap.add_argument("--demo", action="store_true")
    ap.add_argument("--supabase", action="store_true")
    ap.add_argument("--max", type=int, default=None)
    ap.add_argument("--inspect", action="store_true")
    args = ap.parse_args()

    pdf_path = Path(args.pdf)
    if not pdf_path.exists():
        sys.exit(f"No encuentro el PDF: {pdf_path}")

    if args.inspect:
        rows, _ = extract_products(pdf_path, args.max)
        print(f"{len(rows)} productos detectados")
        for r in rows[:5]:
            print(json.dumps({k: r[k] for k in ("page", "title", "reference", "price_wholesale", "box")},
                             ensure_ascii=False))
        return

    if args.demo:
        build_demo(pdf_path, ROOT / "public" / "data" / "seed.json", args.max)
    elif args.supabase:
        build_supabase(pdf_path, args.max)
    else:
        ap.print_help()


if __name__ == "__main__":
    main()

