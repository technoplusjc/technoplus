/* Lógica del carrito (sin DOM).
   Regla silenciosa: 1 unidad -> precio unidad; 2+ -> precio mayor
   para TODAS las unidades del producto. */

import { CONFIG } from './config.js';
import { formatCOP, formatDate } from './format.js';

const KEY = 'tp_cart_v1';

export class Cart {
  constructor() {
    this.items = []; // [{ id, qty }]
    this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        this.items = parsed
          .filter((i) => i && typeof i.id === 'string')
          .map((i) => ({ id: i.id, qty: Math.max(1, Math.min(999, parseInt(i.qty, 10) || 1)) }));
      }
    } catch { this.items = []; }
  }

  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.items)); } catch { /* modo privado */ }
  }

  count() {
    return this.items.reduce((n, i) => n + i.qty, 0);
  }

  add(id, qty = 1) {
    const found = this.items.find((i) => i.id === id);
    if (found) found.qty = Math.min(999, found.qty + qty);
    else this.items.push({ id, qty: Math.max(1, Math.min(999, qty)) });
    this.save();
    return this.items;
  }

  setQty(id, qty) {
    const item = this.items.find((i) => i.id === id);
    if (!item) return;
    const n = Math.max(0, Math.min(999, parseInt(qty, 10) || 0));
    if (n === 0) this.remove(id);
    else { item.qty = n; this.save(); }
  }

  remove(id) {
    this.items = this.items.filter((i) => i.id !== id);
    this.save();
  }

  clear() {
    this.items = [];
    this.save();
  }

  /** Une el carrito con el catálogo actual. Descarta productos no visibles. */
  lines(products) {
    const map = new Map(products.map((p) => [p.id, p]));
    const out = [];
    let changed = false;
    for (const item of this.items) {
      const product = map.get(item.id);
      if (!product) { changed = true; continue; }
      const wholesale = item.qty >= 2;
      const unit = wholesale ? product.price_wholesale : product.price_unit;
      out.push({
        product,
        qty: item.qty,
        wholesale,
        unit,
        subtotal: unit * item.qty,
      });
    }
    if (changed) {
      this.items = this.items.filter((i) => map.has(i.id));
      this.save();
    }
    return out;
  }

  total(products) {
    return this.lines(products).reduce((sum, l) => sum + l.subtotal, 0);
  }
}

export function normalizePhone(raw) {
  return String(raw || '').replace(/[^\d]/g, '');
}

export function validateCustomer(c) {
  const errors = {};
  if (!c.name || c.name.trim().length < 3) errors.name = 'Escribe tu nombre completo.';
  if (c.name && c.name.trim().length > 80) errors.name = 'El nombre es demasiado largo.';
  const phone = normalizePhone(c.phone);
  if (!/^(57)?3\d{9}$/.test(phone)) errors.phone = 'Celular colombiano de 10 dígitos (ej. 310 821 9618).';
  if (!c.city || c.city.trim().length < 3) errors.city = 'Escribe tu ciudad.';
  if (!c.address || c.address.trim().length < 5) errors.address = 'Escribe tu dirección completa.';
  if (c.notes && c.notes.trim().length > 500) errors.notes = 'Máximo 500 caracteres.';
  return errors;
}

export function buildWhatsAppText(summary) {
  const lines = [];
  lines.push('PEDIDO – TECHNO PLUS');
  lines.push(formatDate(summary.created_at));
  lines.push('');
  lines.push('DATOS DEL CLIENTE:');
  lines.push(`Nombre: ${summary.customer.name}`);
  lines.push(`Teléfono: ${summary.customer.phone}`);
  lines.push(`Ciudad: ${summary.customer.city}`);
  lines.push(`Dirección: ${summary.customer.address}`);
  if (summary.customer.notes) lines.push(`Notas: ${summary.customer.notes}`);
  lines.push('');
  lines.push('PRODUCTOS:');
  summary.items.forEach((item, i) => {
    const label = item.price_type === 'mayor' ? 'Precio mayor' : 'Precio unidad';
    lines.push(`${i + 1}. ${item.title}`);
    lines.push(`   ${item.quantity} x ${formatCOP(item.unit_price)} (${label}) = ${formatCOP(item.subtotal)}`);
  });
  lines.push('');
  lines.push(`TOTAL: ${formatCOP(summary.total)}`);
  lines.push('');
  lines.push('Pedido sujeto a confirmación de disponibilidad y envío.');
  return lines.join('\n');
}

export function whatsappLink(text, number = CONFIG.whatsapp) {
  const n = normalizePhone(number) || CONFIG.whatsapp;
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

export function whatsappQuestionLink(number, productName) {
  const text = productName
    ? `Hola Techno Plus, quiero información sobre "${productName}".`
    : 'Hola Techno Plus, quiero información sobre un producto que no encontré en el catálogo.';
  return whatsappLink(text, number);
}
