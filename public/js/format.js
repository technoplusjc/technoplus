/* Formato de moneda y fechas · una sola fuente de verdad. */

/** $50.000 — símbolo $, punto de miles, sin decimales. */
export function formatCOP(value) {
  const n = Math.round(Number(value) || 0);
  return '$' + n.toLocaleString('es-CO', { maximumFractionDigits: 0 }).replace(/\u00A0/g, '.');
}

/** Fecha y hora en America/Bogota, legible para el mensaje de WhatsApp. */
export function formatDate(iso, opts = {}) {
  const d = iso ? new Date(iso) : new Date();
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
    ...opts,
  }).format(d);
}

export function formatDateShort(iso) {
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota', day: '2-digit', month: 'short', year: 'numeric',
  }).format(new Date(iso));
}
