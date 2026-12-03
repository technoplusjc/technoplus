/* Buscador: sin tildes, varias palabras (AND), tolerancia a 1 error
   en palabras de 4+ letras. Sin librerías. */

import { fold, normalize, withinOneEdit, escapeHtml } from './utils.js';

const cache = new WeakMap();

function props(product) {
  if (cache.has(product)) return cache.get(product);
  const title = normalize(product.title);
  const reference = normalize(product.reference || '');
  const description = normalize(product.description || '');
  const tokens = `${title} ${reference} ${description}`.split(' ').filter(Boolean);
  const data = { title, reference, description, tokens };
  cache.set(product, data);
  return data;
}

export function parseQuery(query) {
  return normalize(query).split(' ').filter((w) => w.length > 0);
}

export function productMatches(product, words) {
  if (!words.length) return true;
  const p = props(product);
  return words.every((word) => {
    if (p.title.includes(word) || p.reference.includes(word) || p.description.includes(word)) return true;
    if (word.length >= 4) {
      return p.tokens.some((token) => token.length >= 3 && withinOneEdit(token, word));
    }
    return false;
  });
}

export function scoreProduct(product, words) {
  const p = props(product);
  let score = 0;
  for (const w of words) {
    if (p.title.startsWith(w)) score += 4;
    else if (p.title.includes(w)) score += 3;
    else if (p.reference.includes(w)) score += 3;
    else if (p.description.includes(w)) score += 1;
    else score += 0.5;
  }
  if (product.is_new) score += 0.2;
  return score;
}

export function searchProducts(products, query) {
  const words = parseQuery(query);
  if (!words.length) return [];
  return products
    .filter((p) => productMatches(p, words))
    .map((p) => ({ product: p, score: scoreProduct(p, words) }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.product);
}

/** Resalta coincidencias exactas sin romper el HTML. */
export function highlight(text, query) {
  const source = String(text || '');
  const words = parseQuery(query).filter((w) => w.length >= 2);
  if (!words.length) return escapeHtml(source);

  const folded = fold(source);
  if (folded.length !== source.length) return escapeHtml(source);

  const ranges = [];
  for (const w of words) {
    let from = 0;
    while (from < folded.length) {
      const at = folded.indexOf(w, from);
      if (at === -1) break;
      ranges.push([at, at + w.length]);
      from = at + Math.max(1, w.length - 1);
    }
  }
  if (!ranges.length) return escapeHtml(source);

  ranges.sort((a, b) => a[0] - b[0]);
  const merged = [ranges[0]];
  for (const r of ranges.slice(1)) {
    const last = merged[merged.length - 1];
    if (r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push(r);
  }

  let html = '';
  let cursor = 0;
  for (const [start, end] of merged) {
    html += escapeHtml(source.slice(cursor, start));
    html += `<mark>${escapeHtml(source.slice(start, end))}</mark>`;
    cursor = end;
  }
  html += escapeHtml(source.slice(cursor));
  return html;
}
