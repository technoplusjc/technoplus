/* Modo DEMO: catálogo real del PDF en localStorage, sin servidor.
   Implementa la misma interfaz que el adaptador de Supabase para que la
   tienda y el panel funcionen igual. */

const KEY = 'tp_demo_db_v1';
let cache = null;
let loading = null;

const DEFAULT_SETTINGS = {
  site_name: 'Techno Plus',
  whatsapp_number: '573002540306',
  banner_messages: ['IMPORTADORES DIRECTOS', 'LOS MEJORES PRECIOS PARA TU NEGOCIO O TIENDA'],
  banner_seconds: 6,
};

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch (err) {
    console.warn('No se pudo guardar en localStorage', err);
  }
}

async function load() {
  if (cache) return cache;
  if (loading) return loading;
  loading = (async () => {
    const res = await fetch(new URL('../../data/seed.json', import.meta.url));
    if (!res.ok) throw new Error('No se pudo cargar data/seed.json');
    const seed = await res.json();
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.products)) {
          const seedProducts = new Map((seed.products || []).map((p) => [p.id, p]));
          cache = {
            ...seed,
            ...parsed,
            products: parsed.products.map((product) => {
              const latest = seedProducts.get(product.id) || {};
              return {
                ...latest,
                ...product,
                description: product.description?.trim() ? product.description : (latest.description || ''),
                revisar_duplicado: product.revisar_duplicado ?? latest.revisar_duplicado ?? false,
              };
            }),
            categories: parsed.categories?.length ? parsed.categories : seed.categories,
            settings: { ...DEFAULT_SETTINGS, ...(seed.settings || {}), ...(parsed.settings || {}) },
            orders: parsed.orders || [],
          };
          save();
          return cache;
        }
      }
    } catch { /* seed */ }
    cache = seed;
    cache.settings = { ...DEFAULT_SETTINGS, ...(cache.settings || {}) };
    cache.orders = cache.orders || [];
    save();
    return cache;
  })();
  return loading;
}

function imageOf(img, index) {
  return {
    thumb: img.path_thumb || img.thumb || '',
    large: img.path_large || img.large || img.path_thumb || img.thumb || '',
    alt: img.alt || '',
    sort: img.sort_order ?? index,
  };
}

function shapeProduct(p, cats) {
  const cat = cats.find((c) => c.id === p.category_id) || null;
  return {
    ...p,
    category_name: cat ? cat.name : 'Sin categoría',
    category_visible: cat ? cat.visible : false,
    images: (p.images || []).slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)).map(imageOf),
  };
}

function sortProducts(list) {
  return list.slice().sort((a, b) => {
    const d = new Date(b.created_at) - new Date(a.created_at);
    if (d !== 0) return d;
    return a.title.localeCompare(b.title, 'es');
  });
}

export const demoBackend = {
  mode: 'demo',

  async init() { await load(); },

  async getCategories({ all = false } = {}) {
    const db = await load();
    const list = db.categories.slice().sort((a, b) => a.sort_order - b.sort_order);
    return (all ? list : list.filter((c) => c.visible)).map((c) => ({ ...c }));
  },

  async getProducts({ all = false } = {}) {
    const db = await load();
    const cats = db.categories;
    const visibleCats = new Set(cats.filter((c) => c.visible).map((c) => c.id));
    let list = db.products.map((p) => shapeProduct(p, cats));
    if (!all) {
      list = list.filter((p) => p.visible && (!p.category_id || visibleCats.has(p.category_id)));
    }
    return sortProducts(list);
  },

  async getSettings() {
    const db = await load();
    return { ...DEFAULT_SETTINGS, ...(db.settings || {}) };
  },

  async saveSettings(patch) {
    const db = await load();
    db.settings = { ...(db.settings || {}), ...patch };
    save();
    return db.settings;
  },

  async saveProduct(input) {
    const db = await load();
    const now = new Date().toISOString();
    if (input.id && db.products.some((p) => p.id === input.id)) {
      const idx = db.products.findIndex((p) => p.id === input.id);
      const prev = db.products[idx];
      db.products[idx] = {
        ...prev,
        title: input.title,
        reference: input.reference || null,
        description: input.description || '',
        category_id: input.category_id || null,
        price_unit: Number(input.price_unit) || 0,
        price_wholesale: Number(input.price_wholesale) || 0,
        visible: !!input.visible,
        is_new: !!input.is_new,
        revisar_duplicado: !!input.revisar_duplicado,
        images: input.images || prev.images,
        updated_at: now,
      };
      save();
      return shapeProduct(db.products[idx], db.categories);
    }
    const id = input.id || crypto.randomUUID();
    const product = {
      id,
      title: input.title,
      reference: input.reference || null,
      description: input.description || '',
      category_id: input.category_id || null,
      price_unit: Number(input.price_unit) || 0,
      price_wholesale: Number(input.price_wholesale) || 0,
      visible: !!input.visible,
      is_new: !!input.is_new,
      revisar_duplicado: !!input.revisar_duplicado,
      created_at: now,
      updated_at: now,
      images: input.images || [],
    };
    db.products.push(product);
    save();
    return shapeProduct(product, db.categories);
  },

  async deleteProduct(id) {
    const db = await load();
    db.products = db.products.filter((p) => p.id !== id);
    save();
  },

  async bulkUpdate(ids, patch) {
    const db = await load();
    const set = new Set(ids);
    const now = new Date().toISOString();
    db.products = db.products.map((p) => (set.has(p.id) ? { ...p, ...patch, updated_at: now } : p));
    save();
  },

  async applyPrices(changes) {
    const db = await load();
    const now = new Date().toISOString();
    for (const c of changes) {
      const p = db.products.find((x) => x.id === c.id);
      if (!p) continue;
      if (c.price_unit != null) p.price_unit = Math.max(0, Math.round(c.price_unit));
      if (c.price_wholesale != null) p.price_wholesale = Math.max(0, Math.round(c.price_wholesale));
      p.updated_at = now;
    }
    save();
  },

  async saveCategory(input) {
    const db = await load();
    const name = String(input.name || '').trim();
    if (!name) throw new Error('El nombre de la categoría es obligatorio.');
    const dupe = db.categories.find(
      (c) => c.id !== input.id && c.name.toLowerCase() === name.toLowerCase(),
    );
    if (dupe) throw new Error('Ya existe una categoría con ese nombre.');

    if (input.id) {
      const cat = db.categories.find((c) => c.id === input.id);
      if (!cat) throw new Error('Categoría no encontrada.');
      Object.assign(cat, {
        name,
        visible: input.visible != null ? !!input.visible : cat.visible,
        sort_order: input.sort_order != null ? input.sort_order : cat.sort_order,
      });
      save();
      return cat;
    }
    const slug = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `cat-${Date.now()}`;
    const cat = {
      id: crypto.randomUUID(),
      name,
      slug,
      sort_order: db.categories.length ? Math.max(...db.categories.map((c) => c.sort_order)) + 1 : 1,
      visible: true,
    };
    db.categories.push(cat);
    save();
    return cat;
  },

  async deleteCategory(id, moveTo) {
    const db = await load();
    const cat = db.categories.find((c) => c.id === id);
    if (!cat) return;
    if (cat.slug === 'sin-clasificar') throw new Error('La categoría "Sin clasificar" no se puede eliminar.');
    const affected = db.products.filter((p) => p.category_id === id);
    if (affected.length) {
      if (!moveTo) throw new Error('Indica a qué categoría mover los productos.');
      if (!db.categories.some((c) => c.id === moveTo)) throw new Error('Categoría destino inválida.');
      affected.forEach((p) => { p.category_id = moveTo; });
    }
    db.categories = db.categories.filter((c) => c.id !== id);
    save();
  },

  async reorderCategories(ids) {
    const db = await load();
    ids.forEach((id, i) => {
      const cat = db.categories.find((c) => c.id === id);
      if (cat) cat.sort_order = i + 1;
    });
    save();
  },

  async createOrder(items, customer) {
    const db = await load();
    if (customer.website) throw new Error('No se pudo procesar el pedido.');
    if (!Array.isArray(items) || !items.length) throw new Error('El carrito está vacío.');

    const grouped = new Map();
    for (const it of items) {
      const q = parseInt(it.quantity, 10) || 0;
      if (q < 1 || q > 999) throw new Error('Cantidad inválida.');
      grouped.set(it.id, (grouped.get(it.id) || 0) + q);
    }

    const outItems = [];
    let total = 0;
    for (const [id, quantity] of grouped) {
      if (quantity > 999) throw new Error('Cantidad inválida.');
      const product = db.products.find((p) => p.id === id && p.visible);
      if (!product) throw new Error('Un producto de tu pedido ya no está disponible.');
      const wholesale = quantity >= 2;
      const unit = wholesale ? product.price_wholesale : product.price_unit;
      const subtotal = unit * quantity;
      total += subtotal;
      outItems.push({
        product_id: product.id,
        title: product.title,
        reference: product.reference,
        quantity,
        price_type: wholesale ? 'mayor' : 'unidad',
        unit_price: unit,
        subtotal,
      });
    }

    const now = new Date();
    const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' })
      .format(now).replace(/-/g, '').slice(2);
    const rnd = Math.random().toString(36).slice(2, 8).toUpperCase();
    const order = {
      id: crypto.randomUUID(),
      order_code: `TP-${ymd}-${rnd}`,
      customer_name: customer.name.trim(),
      customer_phone: customer.phone.trim(),
      customer_city: customer.city.trim(),
      customer_address: customer.address.trim(),
      customer_notes: (customer.notes || '').trim() || null,
      total,
      status: 'nuevo',
      created_at: now.toISOString(),
      items: outItems,
    };
    db.orders.unshift(order);
    save();

    return {
      order_code: order.order_code,
      created_at: order.created_at,
      customer: {
        name: order.customer_name, phone: order.customer_phone, city: order.customer_city,
        address: order.customer_address, notes: order.customer_notes,
      },
      items: outItems,
      total,
    };
  },

  async listOrders() {
    const db = await load();
    return db.orders.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  },

  async setOrderStatus(id, status) {
    const db = await load();
    const order = db.orders.find((o) => o.id === id);
    if (order) { order.status = status; save(); }
  },

  async uploadImage(processed) {
    // En demo la imagen viaja como data URL dentro de localStorage.
    return { thumb: processed.thumbUrl, large: processed.largeUrl };
  },

  async removeImages() {},

  async resetDemo() {
    localStorage.removeItem(KEY);
    cache = null;
    loading = null;
    await load();
  },
};

