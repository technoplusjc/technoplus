/* Panel de administración · Techno Plus */

import { CONFIG } from './config.js';
import { db, isDemoMode } from './data/dataService.js';
import { auth } from './data/auth.js';
import { formatCOP, formatDate, formatDateShort } from './format.js';
import { $, $$, el, debounce, escapeHtml, toast, suggestUnitPrice } from './utils.js';
import { icon } from './icons.js';
import { processImage } from './image.js';

const esc = escapeHtml;
const S = {
  user: null,
  products: [],
  categories: [],
  settings: {},
  orders: [],
  view: 'productos',
  selected: new Set(),
  filters: { q: '', cat: 'all', status: 'all' },
  images: [],
  uploadedImagePaths: [],
  editingId: null,
  loading: false,
};

const STATUS = {
  nuevo: 'Nuevo', confirmado: 'Confirmado', enviado: 'Enviado',
  entregado: 'Entregado', cancelado: 'Cancelado',
};
let pendingMfaFactorId = '';

/* ======================================================================== */
/* Arranque                                                                  */
/* ======================================================================== */
init();

async function init() {
  if (isDemoMode()) {
    $('#loginDemo').classList.remove('hidden');
    $('#demoEmail').textContent = CONFIG.demoEmail;
    $('#demoPass').textContent = CONFIG.demoPassword;
    $('#forgotBtn').classList.add('hidden');
  }

  bindLogin();
  bindShell();

  try {
    const wantsRecovery = !isDemoMode()
      && (new URLSearchParams(location.search).has('recuperar') || /type=(?:recovery|invite)/.test(location.hash));
    const user = await auth.current();
    if (wantsRecovery) {
      openResetForm(user);
      return;
    }
    if (user?.mfaRequired || user?.mfaEnrollmentRequired) await showMfaStep(user);
    else if (user) await enter(user);
  } catch (err) {
    console.error(err);
  }
}

/* ======================================================================== */
/* Sesión                                                                    */
/* ======================================================================== */
function bindLogin() {
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#loginEmail').value.trim();
    const pass = $('#loginPass').value;
    const errBox = $('#loginError');
    errBox.textContent = '';
    if (!email || !pass) { errBox.textContent = 'Escribe tu correo y contraseña.'; return; }

    const btn = $('#loginBtn');
    btn.disabled = true;
    btn.textContent = 'Entrando…';
    try {
      const res = await auth.login(email, pass);
      if (res.mfaRequired || res.mfaEnrollmentRequired) {
        await showMfaStep(res);
        return;
      }
      await enter(res);
    } catch (err) {
      errBox.textContent = err.message || 'No se pudo iniciar sesión.';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Entrar';
    }
  });

  $('#mfaForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = $('#mfaCode').value.trim();
    const errBox = $('#mfaError');
    errBox.textContent = '';
    if (!/^\d{6}$/.test(code)) { errBox.textContent = 'El código tiene 6 dígitos.'; return; }
    try {
      const res = await auth.verifyMfa(code);
      await enter(res);
    } catch (err) {
      errBox.textContent = err.message || 'Código inválido.';
    }
  });

  $('#mfaEnrollForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = $('#mfaEnrollCode').value.trim();
    const errBox = $('#mfaEnrollError');
    errBox.textContent = '';
    if (!/^\d{6}$/.test(code)) { errBox.textContent = 'El código tiene 6 dígitos.'; return; }
    try {
      const res = await auth.verifyMfaEnrollment(pendingMfaFactorId, code);
      pendingMfaFactorId = '';
      await enter(res);
    } catch (err) {
      errBox.textContent = err.message || 'No se pudo activar MFA. Revisa el código e inténtalo de nuevo.';
    }
  });

  $('#forgotBtn').addEventListener('click', () => {
    $('#loginError').textContent = '';
    $('#forgotEmail').value = $('#loginEmail').value.trim();
    $('#loginForm').classList.add('hidden');
    $('#forgotForm').classList.remove('hidden');
    $('#forgotEmail').focus();
  });

  $('#forgotBack').addEventListener('click', () => {
    $('#forgotError').textContent = '';
    $('#forgotForm').classList.add('hidden');
    $('#loginForm').classList.remove('hidden');
  });

  $('#forgotForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#forgotEmail').value.trim();
    const errBox = $('#forgotError');
    errBox.textContent = '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      errBox.textContent = 'Escribe un correo válido.';
      return;
    }
    const btn = e.submitter || $('#forgotForm button[type="submit"]');
    btn.disabled = true;
    try {
      await auth.requestReset(email);
      errBox.textContent = 'Listo. Revisa tu correo (y la carpeta de spam) y abre el enlace.';
      errBox.classList.add('ok');
    } catch (err) {
      errBox.textContent = err.message || 'No se pudo enviar el correo.';
      errBox.classList.remove('ok');
    } finally {
      btn.disabled = false;
    }
  });

  $('#resetForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const p1 = $('#newPass').value;
    const p2 = $('#newPass2').value;
    const errBox = $('#resetError');
    errBox.textContent = '';
    if (p1.length < 16) { errBox.textContent = 'Usa al menos 16 caracteres.'; return; }
    if (p1 !== p2) { errBox.textContent = 'Las dos contraseñas no coinciden.'; return; }
    const btn = $('#resetForm button[type="submit"]');
    btn.disabled = true;
    try {
      await auth.updatePassword(p1);
      $('#resetForm').classList.add('hidden');
      $('#loginForm').classList.remove('hidden');
      $('#loginError').textContent = '';
      toast('Contraseña actualizada. Entra con tu nueva contraseña.', 'ok', 5000);
      history.replaceState(null, '', location.pathname);
    } catch (err) {
      errBox.textContent = err.message || 'No se pudo cambiar la contraseña.';
    } finally {
      btn.disabled = false;
    }
  });
}

async function showMfaStep(user) {
  $('#loginForm').classList.add('hidden');
  $('#mfaForm').classList.add('hidden');
  $('#mfaEnrollForm').classList.add('hidden');
  if (user.mfaEnrollmentRequired) {
    const errBox = $('#mfaEnrollError');
    errBox.textContent = '';
    try {
      const setup = await auth.beginMfaEnrollment();
      pendingMfaFactorId = setup.factorId;
      $('#mfaQr').src = setup.qrCode;
      $('#mfaQr').classList.remove('hidden');
      $('#mfaSecret').textContent = setup.secret;
      $('#mfaEnrollForm').classList.remove('hidden');
      $('#mfaEnrollCode').focus();
    } catch (err) {
      $('#loginForm').classList.remove('hidden');
      $('#loginError').textContent = err.message || 'No se pudo preparar la configuración MFA.';
    }
    return;
  }
  $('#mfaForm').classList.remove('hidden');
  $('#mfaCode').focus();
}

function openResetForm(user) {
  $('#loginForm').classList.add('hidden');
  $('#mfaForm').classList.add('hidden');
  $('#mfaEnrollForm').classList.add('hidden');
  $('#forgotForm').classList.add('hidden');
  $('#loginDemo').classList.add('hidden');
  if (!user) {
    $('#loginForm').classList.remove('hidden');
    $('#loginError').textContent = 'El enlace ya se usó o venció. Solicita uno nuevo.';
    return;
  }
  $('#resetForm').classList.remove('hidden');
  $('#newPass').focus();
}

async function enter(user) {
  S.user = user;
  $('#loginScreen').classList.add('hidden');
  $('#appShell').classList.remove('hidden');
  $('#sessionEmail').textContent = user.email || '—';
  $('#sessionMode').textContent = isDemoMode() ? 'Datos locales (demo)' : 'Supabase · sesión segura';

  await loadAll();
  if (!location.hash) location.hash = '#productos';
  route();
  startIdleWatch();
}

async function logout(message) {
  await auth.logout();
  S.user = null;
  S.selected.clear();
  $('#appShell').classList.add('hidden');
  $('#loginScreen').classList.remove('hidden');
  $('#loginPass').value = '';
  $('#mfaForm').classList.add('hidden');
  $('#mfaEnrollForm').classList.add('hidden');
  $('#loginForm').classList.remove('hidden');
  if (message) toast(message, 'info', 4500);
  stopIdleWatch();
}

/* Cierre por inactividad (30 min) */
let idleTimer = null;
let lastActivity = Date.now();
let lastTouch = 0;

function startIdleWatch() {
  lastActivity = Date.now();
  if (idleTimer) return;
  const mark = () => {
    lastActivity = Date.now();
    if (Date.now() - lastTouch > 60000) { lastTouch = Date.now(); auth.touch(); }
  };
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((ev) =>
    window.addEventListener(ev, mark, { passive: true }));
  idleTimer = setInterval(async () => {
    if (!S.user) return;
    const limit = CONFIG.idleMinutes * 60000;
    if (Date.now() - lastActivity > limit) {
      await logout('Sesión cerrada por inactividad (30 minutos).');
    } else {
      const still = await auth.current();
      if (!still) await logout('Tu sesión expiró. Vuelve a entrar.');
    }
  }, 30000);
}

function stopIdleWatch() {
  if (idleTimer) clearInterval(idleTimer);
  idleTimer = null;
}

function bindShell() {
  $('#logoutBtn').addEventListener('click', () => logout());
  $('#logoutMobile').addEventListener('click', () => logout());
  $('#menuBtn').addEventListener('click', () => $('#sidebar').classList.toggle('open'));

  $$('.side-nav a').forEach((a) => a.addEventListener('click', () => {
    $('#sidebar').classList.remove('open');
  }));

  window.addEventListener('hashchange', route);

  $('#editorClose').addEventListener('click', closeEditor);
  $('#editorCancel').addEventListener('click', closeEditor);
  $('#editorOverlay').addEventListener('click', closeEditor);
  $('#editorSave').addEventListener('click', saveEditor);

  $('#modal').addEventListener('click', (e) => {
    if (e.target === $('#modal')) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if ($('#modal').classList.contains('open')) closeModal();
      else if ($('#editor').classList.contains('open')) closeEditor();
    }
  });
}

/* ======================================================================== */
/* Datos                                                                     */
/* ======================================================================== */
async function loadAll() {
  const backend = await db();
  const [products, categories, settings, orders] = await Promise.all([
    backend.getProducts({ all: true }),
    backend.getCategories({ all: true }),
    backend.getSettings(),
    backend.listOrders().catch(() => []),
  ]);
  S.products = products;
  S.categories = categories;
  S.settings = settings;
  S.orders = orders;
}

async function reloadProducts() {
  const backend = await db();
  S.products = await backend.getProducts({ all: true });
  paintRows();
  paintBulkBar();
}

/* ======================================================================== */
/* Rutas                                                                     */
/* ======================================================================== */
function route() {
  if (!S.user) return;
  const view = (location.hash || '#productos').slice(1);
  S.view = ['productos', 'categorias', 'ajustes', 'pedidos'].includes(view) ? view : 'productos';
  $$('.side-nav a').forEach((a) => a.classList.toggle('active', a.dataset.view === S.view));
  S.selected.clear();

  const titles = {
    productos: ['Productos', 'Crea, edita y organiza todo el catálogo.'],
    categorias: ['Categorías', 'Ordena y controla lo que ve el público.'],
    ajustes: ['Ajustes', 'Banner, WhatsApp y datos generales del sitio.'],
    pedidos: ['Pedidos', 'Pedidos registrados desde la tienda.'],
  };
  $('#viewTitle').textContent = titles[S.view][0];
  $('#viewSub').textContent = titles[S.view][1] + (isDemoMode() ? ' · Modo demo (datos locales)' : '');

  const actions = $('#viewActions');
  actions.innerHTML = '';

  if (S.view === 'productos') {
    actions.append(btnPrimary('Nuevo producto', () => openEditor(null)));
  }
  if (S.view === 'pedidos') {
    actions.append(btnGhost('Actualizar', async () => {
      await loadAll();
      renderOrders();
      toast('Pedidos actualizados', 'ok');
    }));
  }

  ({ productos: renderProducts, categorias: renderCategoriesView, ajustes: renderSettings, pedidos: renderOrders })[S.view]();
}

function btnPrimary(label, onClick) {
  const b = el('button', { class: 'btn btn-primary', type: 'button', text: label });
  b.addEventListener('click', onClick);
  return b;
}
function btnGhost(label, onClick) {
  const b = el('button', { class: 'btn btn-ghost', type: 'button', text: label });
  b.addEventListener('click', onClick);
  return b;
}

/* ======================================================================== */
/* Vista: Productos                                                          */
/* ======================================================================== */
function filteredProducts() {
  const q = S.filters.q.trim().toLowerCase();
  return S.products.filter((p) => {
    if (S.filters.cat !== 'all' && p.category_id !== S.filters.cat) return false;
    if (S.filters.status === 'visible' && !p.visible) return false;
    if (S.filters.status === 'hidden' && p.visible) return false;
    if (S.filters.status === 'new' && !p.is_new) return false;
    if (S.filters.status === 'duplicate' && !p.revisar_duplicado) return false;
    if (S.filters.status === 'unclassified') {
      const cat = S.categories.find((c) => c.id === p.category_id);
      if (!cat || cat.slug !== 'sin-clasificar') return false;
    }
    if (q) {
      const hay = `${p.title} ${p.reference || ''}`.toLowerCase();
      if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

function renderProducts() {
  const root = $('#viewRoot');
  const stats = {
    total: S.products.length,
    visible: S.products.filter((p) => p.visible).length,
    hidden: S.products.filter((p) => !p.visible).length,
    news: S.products.filter((p) => p.is_new).length,
  };

  root.innerHTML = `
    <div class="stats">
      <div class="stat"><div class="n">${stats.total}</div><div class="l">Productos</div></div>
      <div class="stat"><div class="n">${stats.visible}</div><div class="l">Visibles</div></div>
      <div class="stat"><div class="n">${stats.hidden}</div><div class="l">Ocultos</div></div>
      <div class="stat red"><div class="n">${stats.news}</div><div class="l">Novedades</div></div>
    </div>
    <div class="panel">
      <div class="toolbar">
        <label class="search-mini">
          ${icon('search', 17)}
          <input id="q" type="search" placeholder="Buscar por nombre o referencia…" value="${esc(S.filters.q)}">
        </label>
        <select id="fCat" aria-label="Filtrar por categoría">
          <option value="all">Todas las categorías</option>
          ${S.categories.map((c) => `<option value="${c.id}" ${S.filters.cat === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
        <select id="fStatus" aria-label="Filtrar por estado">
          <option value="all">Todos</option>
          <option value="visible">Visibles</option>
          <option value="hidden">Ocultos</option>
          <option value="new">Novedades</option>
          <option value="duplicate">A revisar: duplicado</option>
          <option value="unclassified">Sin clasificar</option>
        </select>
        <span class="count" id="prodCount"></span>
      </div>
      <div class="list-head">
        <input type="checkbox" class="chk" id="selectAll" aria-label="Seleccionar todo">
        <span></span><span>Producto</span><span>Categoría</span>
        <span class="unit-col">Unidad</span><span class="may-col">Mayor</span>
        <span>Estado</span><span style="text-align:right">Acciones</span>
      </div>
      <div class="prod-list" id="prodList"></div>
    </div>
    <div id="bulkBar"></div>`;

  $('#fCat').value = S.filters.cat;
  $('#fStatus').value = S.filters.status;

  $('#q').addEventListener('input', debounce((e) => {
    S.filters.q = e.target.value;
    paintRows();
  }, 140));
  $('#fCat').addEventListener('change', (e) => { S.filters.cat = e.target.value; paintRows(); });
  $('#fStatus').addEventListener('change', (e) => { S.filters.status = e.target.value; paintRows(); });
  $('#selectAll').addEventListener('change', (e) => {
    const list = filteredProducts();
    if (e.target.checked) list.forEach((p) => S.selected.add(p.id));
    else list.forEach((p) => S.selected.delete(p.id));
    paintRows();
    paintBulkBar();
  });

  $('#prodList').addEventListener('click', onRowClick);
  $('#prodList').addEventListener('change', onRowChange);

  paintRows();
  paintBulkBar();
}

function paintRows() {
  const list = filteredProducts();
  const box = $('#prodList');
  if (!box) return;
  box.innerHTML = '';

  const count = $('#prodCount');
  if (count) count.textContent = `${list.length} de ${S.products.length}`;

  if (!list.length) {
    box.append(el('div', { class: 'admin-loading', text: 'No hay productos con esos filtros.' }));
    return;
  }

  const catName = (id) => (S.categories.find((c) => c.id === id) || {}).name || 'Sin categoría';
  list.forEach((p) => {
    const row = el('div', { class: `prod-row${S.selected.has(p.id) ? ' selected' : ''}`, dataset: { id: p.id } });
    row.innerHTML = `
      <input type="checkbox" class="chk" data-act="select" ${S.selected.has(p.id) ? 'checked' : ''} aria-label="Seleccionar ${esc(p.title)}">
      <img class="thumb" src="${esc(p.images[0]?.thumb || '')}" alt="" loading="lazy" width="54" height="54">
      <div class="pt">
        <b>${esc(p.title)}</b>
        <small>${esc(p.reference || 'Sin referencia')} · ${formatDateShort(p.created_at)}</small>
      </div>
      <div class="cat">${esc(catName(p.category_id))}</div>
      <div class="price unit-col"><small>Unidad</small>${formatCOP(p.price_unit)}</div>
      <div class="price may-col"><small>Mayor</small>${formatCOP(p.price_wholesale)}</div>
      <div class="flags">
        <span class="flag ${p.visible ? 'on' : 'off'}">${p.visible ? 'Visible' : 'Oculto'}</span>
        ${p.is_new ? '<span class="flag new">Nuevo</span>' : ''}
        ${p.revisar_duplicado ? '<span class="flag off">Revisar duplicado</span>' : ''}
      </div>
      <div class="row-actions">
        <button class="mini-btn" data-act="edit" title="Editar">${icon('edit', 15)}</button>
        <button class="mini-btn" data-act="toggle" title="${p.visible ? 'Ocultar' : 'Mostrar'}">${p.visible ? icon('eye', 15) : icon('eyeoff', 15)}</button>
        <button class="mini-btn danger" data-act="delete" title="Eliminar">${icon('trash', 15)}</button>
      </div>
      <div class="meta-mobile">
        <span>${esc(catName(p.category_id))}</span>
        <span>·</span>
        <span>U ${formatCOP(p.price_unit)}</span>
        <span>·</span>
        <span>M ${formatCOP(p.price_wholesale)}</span>
      </div>`;
    box.append(row);
  });
}

function onRowClick(e) {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const row = e.target.closest('.prod-row');
  const product = S.products.find((p) => p.id === row.dataset.id);
  if (!product) return;
  const act = btn.dataset.act;

  if (act === 'edit') openEditor(product);
  if (act === 'toggle') toggleVisible(product);
  if (act === 'delete') confirmDeleteProduct(product);
}

function onRowChange(e) {
  if (e.target.dataset.act !== 'select') return;
  const row = e.target.closest('.prod-row');
  if (e.target.checked) S.selected.add(row.dataset.id);
  else S.selected.delete(row.dataset.id);
  row.classList.toggle('selected', e.target.checked);
  paintBulkBar();
}

async function toggleVisible(product) {
  const backend = await db();
  await backend.bulkUpdate([product.id], { visible: !product.visible });
  product.visible = !product.visible;
  paintRows();
  toast(product.visible ? 'Producto visible' : 'Producto oculto', 'ok', 1800);
}

function confirmDeleteProduct(product) {
  openModal({
    title: 'Eliminar producto',
    body: `<p>¿Seguro que quieres eliminar <b>${esc(product.title)}</b>? Esta acción no se puede deshacer.</p>`,
    actions: [
      { label: 'Cancelar', kind: 'ghost', onClick: closeModal },
      {
        label: 'Sí, eliminar', kind: 'primary', onClick: async () => {
          const backend = await db();
          await backend.deleteProduct(product.id);
          S.selected.delete(product.id);
          S.products = S.products.filter((p) => p.id !== product.id);
          closeModal();
          paintRows();
          paintBulkBar();
          toast('Producto eliminado', 'ok');
        },
      },
    ],
  });
}

function paintBulkBar() {
  const box = $('#bulkBar');
  if (!box) return;
  box.innerHTML = '';
  if (!S.selected.size) return;

  const bar = el('div', { class: 'bulk-bar' });
  bar.append(el('span', { class: 'n', text: `${S.selected.size} seleccionados` }));

  const doBulk = async (patch, msg) => {
    const backend = await db();
    await backend.bulkUpdate([...S.selected], patch);
    await reloadProducts();
    toast(msg, 'ok');
  };

  bar.append(btnGhost('Mostrar', () => doBulk({ visible: true }, 'Productos visibles')));
  bar.append(btnGhost('Ocultar', () => doBulk({ visible: false }, 'Productos ocultos')));
  bar.append(btnGhost('Marcar novedad', () => doBulk({ is_new: true }, 'Novedades actualizadas')));
  bar.append(btnGhost('Quitar novedad', () => doBulk({ is_new: false }, 'Novedades actualizadas')));
  bar.append(btnGhost('Mover a…', openMoveModal));
  bar.append(btnGhost('Precios %', openPriceTool));
  bar.append(el('button', {
    class: 'mini-btn', type: 'button', 'aria-label': 'Limpiar selección',
    html: icon('close', 16),
    onclick: () => { S.selected.clear(); paintRows(); paintBulkBar(); },
  }));
  box.append(bar);
}

/* ======================================================================== */
/* Mover de categoría                                                        */
/* ======================================================================== */
function openMoveModal() {
  const opts = S.categories.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  openModal({
    title: 'Mover productos',
    body: `<p>Mueve ${S.selected.size} producto(s) a otra categoría.</p>
      <div class="field"><label for="moveTo">Categoría destino</label>
      <select class="input" id="moveTo">${opts}</select></div>`,
    actions: [
      { label: 'Cancelar', kind: 'ghost', onClick: closeModal },
      {
        label: 'Mover', kind: 'primary', onClick: async () => {
          const target = $('#moveTo').value;
          if (!target) return;
          const backend = await db();
          await backend.bulkUpdate([...S.selected], { category_id: target });
          closeModal();
          S.selected.clear();
          await reloadProducts();
          toast('Productos movidos', 'ok');
        },
      },
    ],
  });
}

/* ======================================================================== */
/* Precios masivos                                                           */
/* ======================================================================== */
function openPriceTool() {
  const ids = [...S.selected];
  openModal({
    title: 'Herramienta de precios',
    body: `<p>Aplica un porcentaje a ${ids.length} producto(s). Usa números negativos para descuento.</p>
      <div class="form-grid two">
        <div class="field"><label for="pct">Porcentaje (%)</label>
          <input class="input" id="pct" type="number" step="0.1" value="10">
        </div>
        <div class="field"><label>Aplicar a</label>
          <label class="small" style="display:flex;gap:6px;align-items:center;margin-top:10px">
            <input type="checkbox" id="pUnit" checked> Precio unidad
          </label>
          <label class="small" style="display:flex;gap:6px;align-items:center;margin-top:4px">
            <input type="checkbox" id="pMay" checked> Precio mayor
          </label>
        </div>
      </div>
      <div id="pricePreview" style="margin-top:12px"></div>`,
    actions: [
      { label: 'Cancelar', kind: 'ghost', onClick: closeModal },
      { label: 'Aplicar cambios', kind: 'primary', id: 'applyPrices', onClick: applyPriceTool },
    ],
  });

  const paint = () => {
    const pct = Number($('#pct').value) || 0;
    const useUnit = $('#pUnit').checked;
    const useMay = $('#pMay').checked;
    const selected = S.products.filter((p) => S.selected.has(p.id));
    if (!useUnit && !useMay) {
      $('#pricePreview').innerHTML = '<p class="admin-note">Selecciona al menos un precio.</p>';
      return;
    }
    const rows = selected.slice(0, 8).map((p) => {
      const u = Math.round(p.price_unit * (1 + pct / 100));
      const m = Math.round(p.price_wholesale * (1 + pct / 100));
      return `<tr><td>${esc(p.title)}</td>
        <td class="num">${useUnit ? `${formatCOP(p.price_unit)} → <b class="${pct >= 0 ? 'up' : 'down'}">${formatCOP(u)}</b>` : '—'}</td>
        <td class="num">${useMay ? `${formatCOP(p.price_wholesale)} → <b class="${pct >= 0 ? 'up' : 'down'}">${formatCOP(m)}</b>` : '—'}</td></tr>`;
    }).join('');
    $('#pricePreview').innerHTML = `<div class="preview-wrap"><table class="preview-table">
      <thead><tr><th>Producto</th><th style="text-align:right">Unidad</th><th style="text-align:right">Mayor</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
      ${selected.length > 8 ? `<p class="admin-note" style="margin-top:6px">y ${selected.length - 8} más…</p>` : ''}`;
  };

  $('#pct').addEventListener('input', paint);
  $('#pUnit').addEventListener('change', paint);
  $('#pMay').addEventListener('change', paint);
  paint();
}

async function applyPriceTool() {
  const pct = Number($('#pct').value);
  const useUnit = $('#pUnit').checked;
  const useMay = $('#pMay').checked;
  if (!isFinite(pct) || (!useUnit && !useMay)) {
    toast('Revisa el porcentaje y los precios a aplicar', 'err');
    return;
  }
  const backend = await db();
  const changes = [...S.selected].map((id) => {
    const p = S.products.find((x) => x.id === id);
    const patch = { id };
    if (useUnit) patch.price_unit = Math.max(0, Math.round(p.price_unit * (1 + pct / 100)));
    if (useMay) patch.price_wholesale = Math.max(0, Math.round(p.price_wholesale * (1 + pct / 100)));
    return patch;
  });
  if (backend.applyPrices) await backend.applyPrices(changes);
  else {
    for (const c of changes) {
      const { id, ...patch } = c;
      await backend.bulkUpdate([id], patch);
    }
  }
  closeModal();
  S.selected.clear();
  await reloadProducts();
  toast('Precios actualizados', 'ok');
}

/* ======================================================================== */
/* Editor de producto                                                        */
/* ======================================================================== */
function openEditor(product) {
  S.editingId = product ? product.id : null;
  S.images = product ? product.images.map((i) => ({ ...i })) : [];
  S.uploadedImagePaths = [];

  $('#editorTitle').textContent = product ? 'Editar producto' : 'Nuevo producto';
  const body = $('#editorBody');

  const catOpts = S.categories.map((c) =>
    `<option value="${c.id}" ${product && product.category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('');

  body.innerHTML = `
    <div class="form-grid">
      <div class="field">
        <label for="fTitle">Título <span class="req">*</span></label>
        <input class="input" id="fTitle" maxlength="160" value="${esc(product?.title || '')}">
      </div>
      <div class="form-grid two">
        <div class="field">
          <label for="fRef">Referencia / código</label>
          <input class="input" id="fRef" maxlength="40" value="${esc(product?.reference || '')}">
        </div>
        <div class="field">
          <label for="productCategory">Categoría</label>
          <select class="input" id="productCategory">${catOpts}</select>
        </div>
      </div>
      <div class="form-grid two">
        <div class="field">
          <label for="fUnit">Precio unidad (COP) <span class="req">*</span></label>
          <input class="input" id="fUnit" type="number" min="0" step="100" value="${product?.price_unit ?? 0}">
          <span class="hint">Sugerencia +10%: <button type="button" class="mini-btn" id="suggestUnit" style="display:inline-grid;width:24px;height:24px;vertical-align:middle" title="Aplicar">${icon('up', 13)}</button></span>
        </div>
        <div class="field">
          <label for="fMay">Precio mayor (COP) <span class="req">*</span></label>
          <input class="input" id="fMay" type="number" min="0" step="100" value="${product?.price_wholesale ?? 0}">
        </div>
      </div>
      <div class="field">
        <label for="fDesc">Descripción</label>
        <textarea class="input" id="fDesc" maxlength="1200">${esc(product?.description || '')}</textarea>
      </div>

      <div class="switch-row">
        <div class="sw-txt"><b>Visible en la tienda</b><small>Apágalo para agotados o productos en pausa.</small></div>
        <label class="switch"><input type="checkbox" id="fVisible" ${!product || product.visible ? 'checked' : ''}><span class="track"></span><span class="knob"></span></label>
      </div>
      <div class="switch-row">
        <div class="sw-txt"><b>Marcar como novedad</b><small>Aparece en la sección Novedades.</small></div>
        <label class="switch"><input type="checkbox" id="fNew" ${product?.is_new ? 'checked' : ''}><span class="track"></span><span class="knob"></span></label>
      </div>
      <div class="switch-row">
        <div class="sw-txt"><b>Revisar posible duplicado</b><small>Solo aparece en este panel.</small></div>
        <label class="switch"><input type="checkbox" id="fDuplicate" ${product?.revisar_duplicado ? 'checked' : ''}><span class="track"></span><span class="knob"></span></label>
      </div>

      <div class="field">
        <span class="field-label">Imágenes (máximo 5)</span>
        <div class="img-grid" id="imgGrid"></div>
        <input type="file" id="imgInput" accept="image/jpeg,image/png,image/webp" multiple hidden>
        <span class="img-progress" id="imgProgress"></span>
      </div>
    </div>`;

  $('#suggestUnit').addEventListener('click', () => {
    $('#fUnit').value = suggestUnitPrice($('#fMay').value);
  });
  $('#imgInput').addEventListener('change', addImages);
  $('#imgGrid').addEventListener('click', onImageTools);

  paintImages();
  $('#editor').classList.add('open');
  $('#editor').setAttribute('aria-hidden', 'false');
  $('#editorOverlay').classList.add('is-open');
  document.body.classList.add('no-scroll');
  setTimeout(() => $('#fTitle').focus(), 200);
}

function closeEditor() {
  const pendingPaths = S.uploadedImagePaths.slice();
  S.uploadedImagePaths = [];
  if (pendingPaths.length) {
    db().then((backend) => backend.removeImages(pendingPaths))
      .catch((err) => console.warn('No se pudieron limpiar imágenes sin guardar.', err));
  }
  $('#editor').classList.remove('open');
  $('#editor').setAttribute('aria-hidden', 'true');
  $('#editorOverlay').classList.remove('is-open');
  document.body.classList.remove('no-scroll');
  S.editingId = null;
  S.images = [];
}

function paintImages() {
  const grid = $('#imgGrid');
  if (!grid) return;
  grid.innerHTML = '';
  S.images.forEach((im, i) => {
    const slot = el('div', { class: 'img-slot', dataset: { i } });
    slot.innerHTML = `<img src="${esc(im.thumb)}" alt="">
      <span class="idx">${i + 1}</span>
      <div class="tools">
        <button type="button" data-act="left" title="Mover izquierda">${icon('arrowLeft', 13)}</button>
        <button type="button" data-act="right" title="Mover derecha">${icon('arrowRight', 13)}</button>
        <button type="button" data-act="del" title="Quitar">${icon('trash', 13)}</button>
      </div>`;
    grid.append(slot);
  });
  if (S.images.length < 5) {
    const add = el('button', { class: 'img-add', type: 'button' });
    add.innerHTML = `${icon('image', 20)}<span>Subir foto</span>`;
    add.addEventListener('click', () => $('#imgInput').click());
    grid.append(add);
  }
}

function onImageTools(e) {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const slot = btn.closest('.img-slot');
  const i = Number(slot.dataset.i);
  if (btn.dataset.act === 'del') S.images.splice(i, 1);
  if (btn.dataset.act === 'left' && i > 0) [S.images[i - 1], S.images[i]] = [S.images[i], S.images[i - 1]];
  if (btn.dataset.act === 'right' && i < S.images.length - 1) [S.images[i + 1], S.images[i]] = [S.images[i], S.images[i + 1]];
  paintImages();
}

async function addImages(e) {
  const files = [...e.target.files];
  e.target.value = '';
  if (!files.length) return;
  const progress = $('#imgProgress');
  const backend = await db();

  for (const file of files) {
    if (S.images.length >= 5) { toast('Máximo 5 imágenes por producto', 'info'); break; }
    try {
      progress.textContent = `Procesando ${file.name}…`;
      const processed = await processImage(file);
      const up = await backend.uploadImage(processed);
      S.images.push({ ...up, alt: $('#fTitle').value || '' });
      S.uploadedImagePaths.push(up.thumbPath, up.largePath);
      paintImages();
    } catch (err) {
      toast(err.message || 'No se pudo subir la imagen', 'err', 4500);
    }
  }
  progress.textContent = '';
}

async function saveEditor() {
  const title = $('#fTitle').value.trim();
  const priceUnit = Number($('#fUnit').value);
  const priceMay = Number($('#fMay').value);
  const cat = $('#productCategory').value || null;

  if (title.length < 3) { toast('El título es obligatorio', 'err'); $('#fTitle').focus(); return; }
  if (!isFinite(priceUnit) || priceUnit < 0 || !isFinite(priceMay) || priceMay < 0) {
    toast('Revisa los precios', 'err');
    return;
  }
  if (!cat) { toast('Selecciona una categoría', 'err'); return; }

  const payload = {
    id: S.editingId || undefined,
    title,
    reference: $('#fRef').value.trim(),
    description: $('#fDesc').value.trim(),
    category_id: cat,
    price_unit: Math.round(priceUnit),
    price_wholesale: Math.round(priceMay),
    visible: $('#fVisible').checked,
    is_new: $('#fNew').checked,
    revisar_duplicado: $('#fDuplicate').checked,
    images: S.images.map((im, i) => ({
      path_thumb: im.thumbPath || im.path_thumb || im.thumb,
      path_large: im.largePath || im.path_large || im.large,
      thumb: im.thumb,
      large: im.large,
      alt: title,
      sort_order: i,
    })),
  };

  const btn = $('#editorSave');
  const wasEditing = !!S.editingId;
  btn.disabled = true;
  btn.textContent = 'Guardando…';
  try {
    const backend = await db();
    await backend.saveProduct(payload);
    const keptPaths = new Set(payload.images.flatMap((image) => [image.path_thumb, image.path_large]));
    const unusedPaths = S.uploadedImagePaths.filter((path) => path && !keptPaths.has(path));
    S.uploadedImagePaths = [];
    if (unusedPaths.length) {
      try { await backend.removeImages(unusedPaths); }
      catch (err) { console.warn('Producto guardado, pero quedaron archivos temporales por limpiar.', err); }
    }
    closeEditor();
    await loadAll();
    if (S.view !== 'productos') location.hash = '#productos';
    else { renderProducts(); }
    renderCategoriesIfVisible();
    toast(wasEditing ? 'Producto actualizado' : 'Producto creado', 'ok');
  } catch (err) {
    toast(err.message || 'No se pudo guardar', 'err', 5000);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Guardar producto';
  }
}

function renderCategoriesIfVisible() {
  if (S.view === 'categorias') renderCategoriesView();
}

/* ======================================================================== */
/* Vista: Categorías                                                         */
/* ======================================================================== */
function renderCategoriesView() {
  const root = $('#viewRoot');
  const sorted = S.categories.slice().sort((a, b) => a.sort_order - b.sort_order);

  root.innerHTML = `
    <div class="panel">
      <div class="panel-head">
        <div><h2>Nueva categoría</h2><p>Se agrega al final. Luego puedes reordenarla.</p></div>
      </div>
      <div class="toolbar" style="margin:0">
        <input class="input" id="newCat" maxlength="60" placeholder="Ej. Accesorios de cocina" style="flex:1;min-width:200px;height:40px">
        <button class="btn btn-primary" id="addCat" type="button" style="min-height:40px">Agregar</button>
      </div>
    </div>
    <div class="panel">
      <div class="panel-head">
        <div><h2>Categorías</h2><p>El orden de esta lista es el que ve el público. "Sin clasificar" está oculta.</p></div>
      </div>
      <div class="cat-list" id="catList"></div>
    </div>`;

  const used = (id) => S.products.filter((p) => p.category_id === id).length;
  const list = $('#catList');

  sorted.forEach((cat, i) => {
    const row = el('div', { class: 'cat-row', draggable: 'false', dataset: { id: cat.id } });
    row.innerHTML = `
      <span class="grip">${icon('menu', 16)}</span>
      <div class="cat-name"><input type="text" maxlength="60" value="${esc(cat.name)}" data-role="name" aria-label="Nombre"></div>
      <span class="cat-count">${used(cat.id)} prod.</span>
      ${cat.slug === 'sin-clasificar' ? '<span class="cat-tag">Oculta</span>' : ''}
      <label class="switch" title="Visible al público">
        <input type="checkbox" data-role="visible" ${cat.visible ? 'checked' : ''}>
        <span class="track"></span><span class="knob"></span>
      </label>
      <div class="row-actions">
        <button class="mini-btn" data-act="up" ${i === 0 ? 'disabled' : ''} title="Subir">${icon('up', 15)}</button>
        <button class="mini-btn" data-act="down" ${i === sorted.length - 1 ? 'disabled' : ''} title="Bajar">${icon('down', 15)}</button>
        <button class="mini-btn danger" data-act="del" ${cat.slug === 'sin-clasificar' ? 'disabled' : ''} title="Eliminar">${icon('trash', 15)}</button>
      </div>`;
    list.append(row);
  });

  $('#addCat').addEventListener('click', async () => {
    const name = $('#newCat').value.trim();
    if (name.length < 2) { toast('Escribe un nombre', 'err'); return; }
    try {
      const backend = await db();
      await backend.saveCategory({ name });
      await loadAll();
      renderCategoriesView();
      toast('Categoría creada', 'ok');
    } catch (err) { toast(err.message, 'err'); }
  });
  $('#newCat').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#addCat').click(); });

  list.addEventListener('change', async (e) => {
    const row = e.target.closest('.cat-row');
    const cat = S.categories.find((c) => c.id === row.dataset.id);
    if (!cat) return;
    try {
      const backend = await db();
      if (e.target.dataset.role === 'name') {
        const name = e.target.value.trim();
        if (name.length < 2) { e.target.value = cat.name; return; }
        await backend.saveCategory({ id: cat.id, name, visible: cat.visible, sort_order: cat.sort_order });
        cat.name = name;
        toast('Nombre actualizado', 'ok', 1800);
      }
      if (e.target.dataset.role === 'visible') {
        await backend.saveCategory({ id: cat.id, name: cat.name, visible: e.target.checked, sort_order: cat.sort_order });
        cat.visible = e.target.checked;
        toast(e.target.checked ? 'Categoría visible' : 'Categoría oculta', 'ok', 1800);
      }
    } catch (err) { toast(err.message, 'err'); }
  });

  list.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const row = btn.closest('.cat-row');
    const cat = S.categories.find((c) => c.id === row.dataset.id);
    if (!cat) return;
    const act = btn.dataset.act;
    const backend = await db();

    if (act === 'up' || act === 'down') {
      const ids = sorted.map((c) => c.id);
      const idx = ids.indexOf(cat.id);
      const swap = act === 'up' ? idx - 1 : idx + 1;
      if (swap < 0 || swap >= ids.length) return;
      [ids[idx], ids[swap]] = [ids[swap], ids[idx]];
      await backend.reorderCategories(ids);
      await loadAll();
      renderCategoriesView();
    }

    if (act === 'del') {
      const count = used(cat.id);
      if (count > 0) {
        const opts = S.categories.filter((c) => c.id !== cat.id)
          .map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
        openModal({
          title: 'Eliminar categoría',
          body: `<p><b>${esc(cat.name)}</b> tiene ${count} producto(s). Elige a qué categoría moverlos antes de eliminarla.</p>
            <div class="field"><label for="destCat">Mover a</label><select class="input" id="destCat">${opts}</select></div>`,
          actions: [
            { label: 'Cancelar', kind: 'ghost', onClick: closeModal },
            {
              label: 'Mover y eliminar', kind: 'primary', onClick: async () => {
                const dest = $('#destCat').value;
                await backend.deleteCategory(cat.id, dest);
                closeModal();
                await loadAll();
                renderCategoriesView();
                toast('Categoría eliminada', 'ok');
              },
            },
          ],
        });
      } else {
        openModal({
          title: 'Eliminar categoría',
          body: `<p>¿Eliminar <b>${esc(cat.name)}</b>? No tiene productos.</p>`,
          actions: [
            { label: 'Cancelar', kind: 'ghost', onClick: closeModal },
            {
              label: 'Eliminar', kind: 'primary', onClick: async () => {
                await backend.deleteCategory(cat.id, null);
                closeModal();
                await loadAll();
                renderCategoriesView();
                toast('Categoría eliminada', 'ok');
              },
            },
          ],
        });
      }
    }
  });
}

/* ======================================================================== */
/* Vista: Ajustes                                                            */
/* ======================================================================== */
function renderSettings() {
  const root = $('#viewRoot');
  const messages = (S.settings.banner_messages || []).join('\n');
  const wa = S.settings.whatsapp_number || CONFIG.whatsapp;
  const seconds = S.settings.banner_seconds || 6;

  root.innerHTML = `
    <div class="settings-grid">
      <div class="panel">
        <div class="panel-head"><div><h2>Textos del banner</h2><p>Máximo 4 mensajes cortos. Se rotan automáticamente.</p></div></div>
        <div class="field">
          <label for="setMessages">Mensajes (uno por línea)</label>
          <textarea class="input" id="setMessages" rows="4" style="min-height:110px">${esc(messages)}</textarea>
        </div>
        <div class="form-grid two" style="margin-top:12px">
          <div class="field">
            <label for="setSeconds">Segundos por mensaje</label>
            <input class="input" id="setSeconds" type="number" min="3" max="20" value="${Number(seconds)}">
          </div>
          <div class="field">
            <label for="setWa">WhatsApp (con indicativo)</label>
            <input class="input" id="setWa" inputmode="numeric" value="${esc(wa)}" placeholder="573002540306">
            <span class="hint">Sin + ni espacios. Ej: 573002540306.</span>
          </div>
        </div>
        <div class="field" style="margin-top:12px">
          <label for="setSite">Nombre del sitio</label>
          <input class="input" id="setSite" maxlength="60" value="${esc(S.settings.site_name || 'Techno Plus')}">
        </div>
        <div style="display:flex;justify-content:flex-end;margin-top:16px">
          <button class="btn btn-primary" id="saveSettings" type="button">Guardar ajustes</button>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><div><h2>Vista previa</h2><p>Así se ve el banner en la tienda.</p></div></div>
        <div class="banner-preview"><div class="tx" id="bannerPreview">IMPORTADORES DIRECTOS</div></div>
        <p class="admin-note" style="margin-top:12px">
          El número de WhatsApp se usa en el botón del pie, en el carrito y en el buscador sin resultados.
          ${isDemoMode() ? '<br><br><b>Modo demo:</b> estos cambios quedan en este navegador. Al conectar Supabase se guardan en la nube.' : ''}
        </p>
      </div>

      ${isDemoMode() ? '' : `
        <div class="panel" style="grid-column:1/-1">
          <div class="panel-head"><div><h2>Autenticador del administrador</h2><p>Reemplaza el código de la app autenticadora sin retirar el actual hasta verificar el nuevo.</p></div></div>
          <p class="admin-note">Cuando confirmes el nuevo código, se retirará el autenticador anterior y se cerrarán las otras sesiones administrativas.</p>
          <div style="display:flex;justify-content:flex-end;margin-top:14px">
            <button class="btn btn-primary" id="replaceMfaStart" type="button">Configurar nuevo autenticador</button>
          </div>
          <div id="replaceMfaFlow" class="hidden" style="max-width:420px;margin:20px auto 0">
            <img id="replaceMfaQr" class="mfa-qr" alt="Código QR para el nuevo autenticador">
            <div class="field"><label>Clave manual (si no puedes escanear)</label><code id="replaceMfaSecret" class="mfa-secret"></code></div>
            <form id="replaceMfaForm" novalidate>
              <div class="field"><label for="replaceMfaCode">Código de 6 dígitos de la nueva app</label><input class="input" id="replaceMfaCode" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="000000"></div>
              <div class="login-error" id="replaceMfaError"></div>
              <button class="btn btn-primary btn-block" type="submit">Verificar y reemplazar</button>
            </form>
          </div>
        </div>`}
    </div>`;

  const updatePreview = () => {
    const lines = $('#setMessages').value.split('\n').map((s) => s.trim()).filter(Boolean);
    $('#bannerPreview').textContent = lines[0] || 'IMPORTADORES DIRECTOS';
  };
  $('#setMessages').addEventListener('input', updatePreview);

  if (!isDemoMode()) {
    let newFactorId = '';
    let previousFactorIds = [];
    $('#replaceMfaStart').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const errorBox = $('#replaceMfaError');
      errorBox.textContent = '';
      btn.disabled = true;
      try {
        const setup = await auth.beginMfaReplacement();
        newFactorId = setup.factorId;
        previousFactorIds = setup.previousFactorIds;
        $('#replaceMfaQr').src = setup.qrCode;
        $('#replaceMfaSecret').textContent = setup.secret;
        $('#replaceMfaFlow').classList.remove('hidden');
        $('#replaceMfaCode').focus();
      } catch (err) {
        errorBox.textContent = err.message || 'No se pudo preparar el nuevo autenticador.';
      } finally {
        btn.disabled = false;
      }
    });

    $('#replaceMfaForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = $('#replaceMfaCode').value.trim();
      const errorBox = $('#replaceMfaError');
      const btn = e.submitter || $('#replaceMfaForm button[type="submit"]');
      errorBox.textContent = '';
      if (!/^\d{6}$/.test(code)) { errorBox.textContent = 'El código debe tener 6 dígitos.'; return; }
      btn.disabled = true;
      try {
        const res = await auth.verifyMfaReplacement(newFactorId, previousFactorIds, code);
        $('#replaceMfaFlow').classList.add('hidden');
        await enter(res);
        toast(res.warning || 'Autenticador actualizado. Guarda el acceso en tu nueva app.', res.warning ? 'info' : 'ok', 7000);
      } catch (err) {
        errorBox.textContent = err.message || 'No se pudo verificar el nuevo autenticador.';
      } finally {
        btn.disabled = false;
      }
    });
  }

  $('#saveSettings').addEventListener('click', async () => {
    const msgs = $('#setMessages').value.split('\n').map((s) => s.trim()).filter(Boolean);
    const secs = Math.max(3, Math.min(20, Number($('#setSeconds').value) || 6));
    const number = $('#setWa').value.replace(/\D/g, '');
    if (!msgs.length) { toast('Escribe al menos un mensaje', 'err'); return; }
    if (msgs.length > 4) { toast('Máximo 4 mensajes', 'err'); return; }
    if (!/^57\d{10}$/.test(number)) { toast('WhatsApp inválido: usa 57 + 10 dígitos', 'err'); return; }

    const btn = $('#saveSettings');
    btn.disabled = true;
    try {
      const backend = await db();
      S.settings = await backend.saveSettings({
        banner_messages: msgs,
        banner_seconds: secs,
        whatsapp_number: number,
        site_name: $('#setSite').value.trim() || 'Techno Plus',
      });
      toast('Ajustes guardados', 'ok');
    } catch (err) {
      toast(err.message || 'No se pudieron guardar', 'err');
    } finally {
      btn.disabled = false;
    }
  });
}

/* ======================================================================== */
/* Vista: Pedidos                                                            */
/* ======================================================================== */
function renderOrders() {
  const root = $('#viewRoot');
  root.innerHTML = '';

  if (!S.orders.length) {
    root.innerHTML = `<div class="panel"><div class="admin-loading">
      Todavía no hay pedidos.<br><br>
      <span class="admin-note">Los pedidos se crean al finalizar el carrito por WhatsApp.</span>
    </div></div>`;
    return;
  }

  const wrap = el('div', { style: 'display:grid;gap:10px' });
  S.orders.forEach((o) => {
    const items = o.items || o.order_items || [];
    const card = el('div', { class: 'order-card' });
    const rows = items.map((it) => {
      const label = it.price_type === 'mayor' ? 'mayor' : 'unidad';
      return `<div class="order-item">
        <span class="oi-name">${esc(it.product_title || it.title)} <small>× ${it.quantity} (${label})</small></span>
        <span>${formatCOP(it.subtotal)}</span></div>`;
    }).join('');

    card.innerHTML = `
      <div class="order-head">
        <div>
          <div class="code">${esc(o.order_code)}</div>
          <div class="date">${formatDate(o.created_at)}</div>
        </div>
        <select class="order-status" data-id="${o.id}" aria-label="Estado del pedido">
          ${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${o.status === k ? 'selected' : ''}>${v}</option>`).join('')}
        </select>
      </div>
      <div class="order-customer">
        <b>${esc(o.customer_name)}</b>
        <span>${esc(o.customer_phone)} · ${esc(o.customer_city)}</span>
        <span>${esc(o.customer_address)}</span>
        ${o.customer_notes ? `<span class="muted">Notas: ${esc(o.customer_notes)}</span>` : ''}
      </div>
      <div class="order-items">${rows}</div>
      <div class="order-foot">
        <div class="order-total"><small>Total</small>${formatCOP(o.total)}</div>
        <a class="btn btn-ghost" style="min-height:34px;font-size:12px" target="_blank" rel="noopener"
           href="https://wa.me/${esc((o.customer_phone || '').replace(/\D/g, '').replace(/^0+/, ''))}">Escribir al cliente</a>
      </div>`;
    wrap.append(card);
  });
  root.append(wrap);

  wrap.addEventListener('change', async (e) => {
    const sel = e.target.closest('.order-status');
    if (!sel) return;
    try {
      const backend = await db();
      await backend.setOrderStatus(sel.dataset.id, sel.value);
      const order = S.orders.find((o) => o.id === sel.dataset.id);
      if (order) order.status = sel.value;
      toast('Estado actualizado', 'ok', 1800);
    } catch (err) { toast(err.message, 'err'); }
  });
}

/* ======================================================================== */
/* Modal genérico                                                            */
/* ======================================================================== */
function openModal({ title, body, actions = [] }) {
  const box = $('#modalBox');
  box.innerHTML = `<h3>${esc(title)}</h3><div id="modalBody"></div><div class="foot" id="modalFoot"></div>`;
  const bodyBox = $('#modalBody');
  if (typeof body === 'string') bodyBox.innerHTML = body;
  else bodyBox.append(body);

  const foot = $('#modalFoot');
  actions.forEach((a) => {
    const b = el('button', {
      class: `btn ${a.kind === 'ghost' ? 'btn-ghost' : 'btn-primary'}`,
      type: 'button',
      text: a.label,
      id: a.id || '',
    });
    b.addEventListener('click', a.onClick);
    foot.append(b);
  });

  $('#modal').classList.add('open');
  const first = box.querySelector('input, select, textarea');
  if (first) setTimeout(() => first.focus(), 100);
}

function closeModal() {
  $('#modal').classList.remove('open');
  $('#modalBox').innerHTML = '';
}

