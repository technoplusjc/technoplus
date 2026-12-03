/* Adaptador Supabase. Se carga solo cuando CONFIG tiene URL + anon key.
   Nunca usa service_role en el navegador. */

import { CONFIG } from '../config.js';

let clientPromise = null;

export function getClient() {
  if (!clientPromise) {
    clientPromise = import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm')
      .then(({ createClient }) => createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      }));
  }
  return clientPromise;
}

function shapeProduct(row, signedUrls = new Map()) {
  const imgs = (row.product_images || [])
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((i) => ({
      thumb: signedUrls.get(i.path_thumb) || i.path_thumb || '',
      large: signedUrls.get(i.path_large || i.path_thumb) || i.path_large || i.path_thumb || '',
      thumbPath: i.path_thumb,
      largePath: i.path_large || i.path_thumb,
      alt: i.alt || row.title,
      sort: i.sort_order,
    }));
  return {
    ...row,
    category_name: row.categories ? row.categories.name : 'Sin categoría',
    category_visible: row.categories ? row.categories.visible : false,
    images: imgs,
  };
}

const PRODUCT_SELECT = '*,product_images(*),categories(id,name,visible)';
const IMAGE_URL_TTL_SECONDS = 60 * 60;

async function signImagePaths(sb, paths) {
  const unique = [...new Set(paths.filter((path) => path && !/^(https?:|data:)/.test(path)))];
  if (!unique.length) return new Map();
  const { data, error } = await sb.storage.from('product-images')
    .createSignedUrls(unique, IMAGE_URL_TTL_SECONDS);
  if (error) throw error;
  return new Map((data || []).filter((item) => item.signedUrl && !item.error)
    .map((item) => [item.path, item.signedUrl]));
}

export const supabaseBackend = {
  mode: 'supabase',

  async init() { await getClient(); },

  async getCategories({ all = false } = {}) {
    const sb = await getClient();
    let q = sb.from('categories').select('*').order('sort_order', { ascending: true });
    if (!all) q = q.eq('visible', true);
    const { data, error } = await q;
    if (error) throw error;
    return data || [];
  },

  async getProducts({ all = false } = {}) {
    const sb = await getClient();
    let q = sb.from('products').select(PRODUCT_SELECT).order('created_at', { ascending: false });
    if (!all) q = q.eq('visible', true);
    const { data, error } = await q;
    if (error) throw error;
    const cats = await this.getCategories({ all: true });
    const visibleCats = new Set(cats.filter((c) => c.visible).map((c) => c.id));
    const rows = data || [];
    const paths = rows.flatMap((row) => (row.product_images || [])
      .flatMap((img) => [img.path_thumb, img.path_large || img.path_thumb]));
    const signedUrls = await signImagePaths(sb, paths);
    const list = rows.map((row) => shapeProduct(row, signedUrls));
    return all ? list : list.filter((p) => !p.category_id || visibleCats.has(p.category_id));
  },

  async getSettings() {
    const sb = await getClient();
    const { data, error } = await sb.from('settings').select('key,value');
    if (error) throw error;
    const out = {};
    (data || []).forEach((row) => { out[row.key] = row.value; });
    return out;
  },

  async saveSettings(patch) {
    const sb = await getClient();
    const rows = Object.entries(patch).map(([key, value]) => ({ key, value, is_public: true }));
    const { error } = await sb.from('settings').upsert(rows, { onConflict: 'key' });
    if (error) throw error;
    return { ...(await this.getSettings()), ...patch };
  },

  async saveProduct(input) {
    const sb = await getClient();
    const payload = {
      title: input.title,
      reference: input.reference || null,
      description: input.description || '',
      category_id: input.category_id || null,
      price_unit: Number(input.price_unit) || 0,
      price_wholesale: Number(input.price_wholesale) || 0,
      visible: !!input.visible,
      is_new: !!input.is_new,
      revisar_duplicado: !!input.revisar_duplicado,
    };
    let productId = input.id;
    if (productId) {
      const { error } = await sb.from('products').update(payload).eq('id', productId);
      if (error) throw error;
    } else {
      const { data, error } = await sb.from('products').insert(payload).select('id').single();
      if (error) throw error;
      productId = data.id;
    }

    // Imágenes: se reescribe el orden completo (máximo 5).
    const images = (input.images || []).slice(0, 5);
    const { data: previousImages, error: previousError } = await sb.from('product_images')
      .select('path_thumb,path_large').eq('product_id', productId);
    if (previousError) throw previousError;
    const { error: delErr } = await sb.from('product_images').delete().eq('product_id', productId);
    if (delErr) throw delErr;
    if (images.length) {
      const rows = images.map((img, i) => ({
        product_id: productId,
        path_thumb: img.thumbPath || img.path_thumb || img.thumb,
        path_large: img.largePath || img.path_large || img.large,
        alt: img.alt || input.title,
        sort_order: i,
      }));
      const { error } = await sb.from('product_images').insert(rows);
      if (error) throw error;
    }
    const keep = new Set(images.flatMap((image) => [
      image.thumbPath || image.path_thumb || image.thumb,
      image.largePath || image.path_large || image.large,
    ]));
    const unused = (previousImages || []).flatMap((image) => [image.path_thumb, image.path_large])
      .filter((path, index, all) => path && !keep.has(path) && all.indexOf(path) === index);
    if (unused.length) {
      const { error } = await sb.storage.from('product-images').remove(unused);
      if (error) console.warn('Producto guardado, pero quedaron imágenes anteriores por limpiar.', error);
    }
    return { id: productId };
  },

  async deleteProduct(id) {
    const sb = await getClient();
    const { data: images, error: listError } = await sb.from('product_images')
      .select('path_thumb,path_large').eq('product_id', id);
    if (listError) throw listError;
    const { error } = await sb.from('products').delete().eq('id', id);
    if (error) throw error;
    const paths = [...new Set((images || []).flatMap((image) => [image.path_thumb, image.path_large]).filter(Boolean))];
    if (paths.length) {
      const { error: removeError } = await sb.storage.from('product-images').remove(paths);
      if (removeError) console.warn('Producto eliminado, pero quedaron imágenes por limpiar.', removeError);
    }
  },

  async bulkUpdate(ids, patch) {
    const sb = await getClient();
    const { error } = await sb.from('products').update(patch).in('id', ids);
    if (error) throw error;
  },

  async applyPrices(changes) {
    const sb = await getClient();
    await Promise.all(changes.map((c) => {
      const { id, ...patch } = c;
      return sb.from('products').update(patch).eq('id', id);
    }));
  },

  async saveCategory(input) {
    const sb = await getClient();
    const payload = { name: input.name.trim(), visible: input.visible !== false };
    if (input.sort_order != null) payload.sort_order = input.sort_order;
    if (input.id) {
      const { error } = await sb.from('categories').update(payload).eq('id', input.id);
      if (error) throw error;
    } else {
      payload.slug = input.name.trim().toLowerCase().normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
        || `cat-${Date.now()}`;
      const { error } = await sb.from('categories').insert(payload);
      if (error) throw error;
    }
  },

  async deleteCategory(id, moveTo) {
    const sb = await getClient();
    if (moveTo) {
      const { error } = await sb.from('products').update({ category_id: moveTo }).eq('category_id', id);
      if (error) throw error;
    }
    const { error } = await sb.from('categories').delete().eq('id', id);
    if (error) throw error;
  },

  async reorderCategories(ids) {
    const sb = await getClient();
    await Promise.all(ids.map((id, i) => sb.from('categories').update({ sort_order: i + 1 }).eq('id', id)));
  },

  async createOrder(items, customer) {
    const sb = await getClient();
    const { data, error } = await sb.rpc('create_order', {
      p_items: items.map((i) => ({ id: i.id, quantity: i.quantity })),
      p_customer: {
        name: customer.name,
        phone: customer.phone,
        city: customer.city,
        address: customer.address,
        notes: customer.notes || '',
        website: customer.website || '',
      },
    });
    if (error) throw new Error(error.message || 'No se pudo registrar el pedido.');
    return data;
  },

  async listOrders() {
    const sb = await getClient();
    const { data, error } = await sb.from('orders')
      .select('*,order_items(*)')
      .order('created_at', { ascending: false })
      .limit(300);
    if (error) throw error;
    return data || [];
  },

  async setOrderStatus(id, status) {
    const sb = await getClient();
    const { error } = await sb.from('orders').update({ status }).eq('id', id);
    if (error) throw error;
  },

  async uploadImage(processed) {
    const sb = await getClient();
    const key = crypto.randomUUID();
    const upload = async (blob, kind) => {
      const path = `products/${key}/${kind}.webp`;
      const { error } = await sb.storage.from('product-images')
        .upload(path, blob, { contentType: 'image/webp', upsert: true });
      if (error) throw error;
      return path;
    };
    const [thumbPath, largePath] = await Promise.all([
      upload(processed.thumbBlob, 'thumb'),
      upload(processed.largeBlob, 'large'),
    ]);
    const urls = await signImagePaths(sb, [thumbPath, largePath]);
    return { thumb: urls.get(thumbPath), large: urls.get(largePath), thumbPath, largePath };
  },

  async removeImages(paths) {
    const unique = [...new Set((paths || []).filter(Boolean))];
    if (!unique.length) return;
    const sb = await getClient();
    const { error } = await sb.storage.from('product-images').remove(unique);
    if (error) throw error;
  },
};
