/* Tienda pública · Techno Plus */

import { CONFIG } from './config.js';
import { db, isDemoMode } from './data/dataService.js';
import { formatCOP } from './format.js';
import { $, $$, el, debounce, escapeHtml, isLowEnd, onIdle, toast } from './utils.js';
import { icon } from './icons.js';
import { searchProducts, highlight } from './search.js';
import {
  Cart, validateCustomer, buildWhatsAppText, whatsappLink,
  whatsappQuestionLink, normalizePhone,
} from './cart.js';

const cart = new Cart();
const state = {
  products: [],
  categories: [],
  settings: {},
  activeCat: 'all',
  query: '',
  page: 1,
  matches: null,
  bannerIndex: 0,
  lastFocus: null,
  summary: null,
};

const PLACEHOLDER = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
     <rect width="400" height="400" fill="#fff"/>
     <circle cx="200" cy="182" r="98" fill="#E10600" opacity=".1"/>
     <text x="200" y="212" font-family="Arial Black,Arial" font-size="92" font-weight="900"
       text-anchor="middle" fill="#E10600">TP</text>
     <text x="200" y="320" font-family="Arial" font-size="18" letter-spacing="3"
       text-anchor="middle" fill="#9aa0aa">TECHNO PLUS</text>
   </svg>`);

const imgSrc = (src) => (!src ? PLACEHOLDER : src);

/* --------------------------------------------------------------- Arranque */
boot();

async function boot() {
  setupBackground();
  setupHeader();
  setupSearch();
  setupCategoriesChrome();
  setupCartUI();
  setupProductModal();
  setupKeyboard();
  renderSkeletons();

  try {
    const backend = await db();
    const [products, categories, settings] = await Promise.all([
      backend.getProducts(),
      backend.getCategories(),
      backend.getSettings(),
    ]);
    state.products = products;
    state.categories = categories;
    state.settings = settings;

    renderBanner();
    renderCategories();
    renderNovedades();
    renderCatalog(true);
    renderCart();
    updateCartBadge(false);
    renderFooter();
  } catch (err) {
    console.error(err);
    showFatal(err);
  }
}

function showFatal(err) {
  const main = $('main');
  main.innerHTML = '';
  main.append(el('div', { class: 'container' }, [
    el('div', { class: 'empty', style: 'margin-top:40px' }, [
      el('div', { class: 'emoji', text: '⚠️' }),
      el('h3', { text: 'No se pudo cargar el catálogo' }),
      el('p', { text: 'Si abriste el archivo con doble clic, el navegador bloquea los módulos. Sirve la carpeta con un servidor local (ver README) o revisa la configuración de Supabase.' }),
      el('p', { class: 'small', text: String(err.message || err) }),
    ]),
  ]));
}

/* ------------------------------------------------------------------ Fondo */
function setupBackground() {
  const lite = isLowEnd();
  if (lite) document.body.classList.add('reduce-fx');
  const fx = $('.bg-fx');
  if (lite) fx.classList.add('lite');

  const dots = lite ? 4 : 10;
  for (let i = 0; i < dots; i++) {
    const d = el('span', { class: 'dot' });
    d.style.left = `${5 + Math.random() * 90}%`;
    d.style.top = `${20 + Math.random() * 70}%`;
    d.style.animationDuration = `${12 + Math.random() * 16}s`;
    d.style.animationDelay = `${Math.random() * 12}s`;
    fx.append(d);
  }

  let raf = 0;
  window.addEventListener('scroll', () => {
    if (raf || lite) return;
    raf = requestAnimationFrame(() => {
      fx.style.transform = `translate3d(0, ${Math.min(window.scrollY * -0.035, -60)}px, 0)`;
      raf = 0;
    });
  }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    fx.classList.toggle('paused', document.hidden);
  });
}

/* --------------------------------------------------------------- Encabezado */
function setupHeader() {
  const header = $('#siteHeader');
  window.addEventListener('scroll', () => {
    header.classList.toggle('scrolled', window.scrollY > 8);
  }, { passive: true });

  $('#cartBtn').addEventListener('click', openCart);
}

/* ----------------------------------------------------------------- Buscador */
function setupSearch() {
  const input = $('#searchInput');
  const clear = $('#searchClear');
  const form = $('#searchForm');
  const suggest = $('#suggest');

  const run = debounce(() => {
    state.query = input.value;
    state.page = 1;
    clear.classList.toggle('show', input.value.length > 0);
    renderCatalog(true);
    renderSuggestions();
  }, 150);

  input.addEventListener('input', run);
  input.addEventListener('focus', () => {
    if (input.value.trim().length >= 1) renderSuggestions();
  });

  clear.addEventListener('click', () => {
    input.value = '';
    state.query = '';
    clear.classList.remove('show');
    closeSuggest();
    renderCatalog(true);
    input.focus();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    state.query = input.value;
    state.page = 1;
    closeSuggest();
    renderCatalog(true);
    $('#catalogSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-box')) closeSuggest();
  });
}

function renderSuggestions() {
  const box = $('#suggest');
  const query = state.query.trim();
  if (!query) return closeSuggest();

  const found = searchProducts(state.products, query);
  box.innerHTML = '';

  if (!found.length) {
    box.append(el('div', { class: 'suggest-empty' }, [
      el('div', { text: `No encontramos "${query}".` }),
      el('a', {
        class: 'btn btn-wa', target: '_blank', rel: 'noopener',
        href: whatsappQuestionLink(state.settings.whatsapp_number, query),
      }, [icon('whatsapp', 16), 'Preguntar por WhatsApp']),
    ]));
    box.classList.add('open');
    return;
  }

  found.slice(0, 6).forEach((p) => {
    const btn = el('button', { class: 'suggest-item', type: 'button' });
    const img = el('img', { src: imgSrc(p.images[0]?.thumb), alt: '', loading: 'lazy', width: '48', height: '48' });
    const info = el('span', { style: 'min-width:0' });
    const name = el('span', { class: 's-name' });
    name.innerHTML = highlight(p.title, query);
    const prices = el('span', { class: 's-prices' }, [
      el('span', { class: 'u', text: `Unidad ${formatCOP(p.price_unit)}` }),
      el('span', { class: 'm', text: `Mayor ${formatCOP(p.price_wholesale)}` }),
    ]);
    info.append(name, prices);
    btn.append(img, info);
    btn.addEventListener('click', () => {
      closeSuggest();
      openProduct(p.id);
    });
    box.append(btn);
  });

  const all = el('button', {
    class: 'suggest-all', type: 'button',
    text: `Ver los ${found.length} resultados`,
  });
  all.addEventListener('click', () => {
    closeSuggest();
    $('#catalogSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  box.append(all);
  box.classList.add('open');
}

function closeSuggest() {
  $('#suggest').classList.remove('open');
}

/* ----------------------------------------------------------------- Banner */
function renderBanner() {
  const msgs = (state.settings.banner_messages || []).filter(Boolean);
  const list = msgs.length ? msgs : ['IMPORTADORES DIRECTOS'];
  const msgEl = $('#bannerMsg');
  const dots = $('#bannerDots');

  const paint = (i) => {
    state.bannerIndex = i % list.length;
    msgEl.textContent = list[state.bannerIndex];
    msgEl.setAttribute('data-text', list[state.bannerIndex]);
    $$('button', dots).forEach((d, k) => d.classList.toggle('on', k === state.bannerIndex));
  };

  dots.innerHTML = '';
  list.forEach((_, i) => {
    const b = el('button', { type: 'button', 'aria-label': `Mensaje ${i + 1}` });
    b.addEventListener('click', () => { paint(i); restart(); });
    dots.append(b);
  });
  dots.classList.toggle('hidden', list.length < 2);
  paint(0);

  let timer = null;
  const secs = Math.max(3, Math.min(20, Number(state.settings.banner_seconds) || 6));
  const start = () => {
    if (list.length < 2) return;
    timer = setInterval(() => {
      msgEl.classList.add('swap');
      setTimeout(() => {
        paint(state.bannerIndex + 1);
        msgEl.classList.remove('swap');
      }, 320);
    }, secs * 1000);
  };
  const restart = () => { clearInterval(timer); start(); };
  start();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearInterval(timer);
    else restart();
  });
}

/* -------------------------------------------------------------- Categorías */
function setupCategoriesChrome() {
  const bar = $('#catsBar');
  let down = false, startX = 0, startScroll = 0, moved = false;

  bar.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') return;
    down = true; moved = false;
    startX = e.clientX; startScroll = bar.scrollLeft;
    bar.classList.add('dragging');
  });
  bar.addEventListener('pointermove', (e) => {
    if (!down) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) > 5) moved = true;
    bar.scrollLeft = startScroll - dx;
  });
  const up = () => { down = false; bar.classList.remove('dragging'); };
  bar.addEventListener('pointerup', up);
  bar.addEventListener('pointerleave', up);
  bar.addEventListener('click', (e) => {
    if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; }
  }, true);

  $('#catsPrev').addEventListener('click', () => bar.scrollBy({ left: -300, behavior: 'smooth' }));
  $('#catsNext').addEventListener('click', () => bar.scrollBy({ left: 300, behavior: 'smooth' }));
}

function renderCategories() {
  const bar = $('#catsBar');
  bar.innerHTML = '';
  const items = [{ id: 'all', name: 'Todos' }, ...state.categories];
  items.forEach((cat) => {
    const btn = el('button', {
      class: `cat-pill${state.activeCat === cat.id ? ' active' : ''}`,
      type: 'button',
      dataset: { cat: cat.id },
      text: cat.name,
    });
    btn.addEventListener('click', () => selectCategory(cat.id));
    bar.append(btn);
  });
  centerActive(false);
}

function centerActive(smooth = true) {
  const bar = $('#catsBar');
  const active = $('.cat-pill.active', bar);
  if (!active) return;
  const left = active.offsetLeft - bar.clientWidth / 2 + active.offsetWidth / 2;
  bar.scrollTo({ left, behavior: smooth ? 'smooth' : 'auto' });
}

function selectCategory(id) {
  state.activeCat = id;
  state.query = '';
  state.page = 1;
  $('#searchInput').value = '';
  $('#searchClear').classList.remove('show');
  closeSuggest();
  $$('.cat-pill').forEach((b) => b.classList.toggle('active', b.dataset.cat === id));
  centerActive(true);
  renderCatalog(true);
  $('#catalogSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* --------------------------------------------------------------- Novedades */
function renderNovedades() {
  const flag = state.products.filter((p) => p.is_new);
  const list = (flag.length ? flag : state.products).slice(0, 12);
  const grid = $('#newGrid');
  grid.innerHTML = '';
  if (!list.length) { $('#newSection').classList.add('hidden'); return; }
  list.forEach((p) => grid.append(productCard(p)));
  observeCards(grid);
}

/* ---------------------------------------------------------------- Catálogo */
function currentList() {
  if (state.query.trim()) return searchProducts(state.products, state.query);
  if (state.activeCat === 'all') return state.products;
  return state.products.filter((p) => p.category_id === state.activeCat);
}

function renderCatalog(reset = false) {
  if (reset) state.page = 1;
  const list = currentList();
  state.matches = list;
  const grid = $('#catalogGrid');

  const title = $('#catalogTitle');
  const info = $('#resultsInfo');
  const active = state.categories.find((c) => c.id === state.activeCat);

  if (state.query.trim()) {
    title.textContent = `Resultados`;
    info.innerHTML = `<b>${list.length}</b> ${list.length === 1 ? 'producto' : 'productos'} para “${escapeHtml(state.query.trim())}”`;
  } else {
    title.textContent = state.activeCat === 'all' ? 'Todos los productos' : (active ? active.name : 'Productos');
    info.innerHTML = `<b>${list.length}</b> ${list.length === 1 ? 'producto' : 'productos'}`;
  }

  const filter = $('#resultsFilter');
  filter.innerHTML = '';
  if (state.query.trim() || state.activeCat !== 'all') {
    const chip = el('span', { class: 'chip' });
    chip.append(el('span', { text: state.query.trim() ? `Búsqueda: ${state.query.trim()}` : active?.name || '' }));
    const x = el('button', { type: 'button', 'aria-label': 'Quitar filtro' });
    x.innerHTML = icon('close', 14);
    x.addEventListener('click', () => {
      if (state.query.trim()) {
        state.query = '';
        $('#searchInput').value = '';
        $('#searchClear').classList.remove('show');
      } else {
        state.activeCat = 'all';
        $$('.cat-pill').forEach((b) => b.classList.toggle('active', b.dataset.cat === 'all'));
      }
      renderCatalog(true);
    });
    chip.append(x);
    filter.append(chip);
  }

  const perPage = CONFIG.pageSize;
  const visible = list.slice(0, state.page * perPage);
  grid.innerHTML = '';

  if (!list.length) {
    const empty = el('div', { class: 'empty', style: 'grid-column:1/-1' }, [
      el('div', { class: 'emoji', text: '🔎' }),
      el('h3', { text: 'No encontramos ese producto' }),
      el('p', { text: 'Prueba con otra palabra o escríbenos y lo buscamos por ti.' }),
      el('a', {
        class: 'btn btn-wa', target: '_blank', rel: 'noopener',
        href: whatsappQuestionLink(state.settings.whatsapp_number, state.query),
      }, [icon('whatsapp', 18), 'Preguntar por WhatsApp']),
    ]);
    grid.append(empty);
    $('#loadMoreWrap').classList.add('hidden');
    return;
  }

  visible.forEach((p) => grid.append(productCard(p)));
  observeCards(grid);

  const wrap = $('#loadMoreWrap');
  wrap.classList.toggle('hidden', visible.length >= list.length);
  const btn = $('#loadMore');
  btn.textContent = `Ver más (${list.length - visible.length})`;
}

function productCard(p) {
  const card = el('article', { class: 'card', dataset: { id: p.id } });
  const media = el('div', { class: 'card-media' });
  const img = el('img', {
    src: imgSrc(p.images[0]?.thumb), alt: p.title, loading: 'lazy',
    width: '400', height: '400', decoding: 'async',
  });
  media.append(img);
  if (p.is_new) media.append(el('span', { class: 'badge-new', text: 'NUEVO' }));

  const name = el('h3', { class: 'card-name', text: p.title });

  const prices = el('div', { class: 'card-prices' }, [
    el('span', { class: 'card-price-u' }, [document.createTextNode('Unidad '), el('b', { text: formatCOP(p.price_unit) })]),
    el('span', { class: 'card-price-m' }, [el('small', { text: 'Mayor' }), document.createTextNode(` ${formatCOP(p.price_wholesale)}`)]),
  ]);

  const add = el('button', { class: 'card-add', type: 'button', 'aria-label': `Agregar ${p.title} al carrito` });
  add.innerHTML = `${icon('cart', 15)}<span>Agregar</span>`;
  add.addEventListener('click', (e) => {
    e.stopPropagation();
    cart.add(p.id, 1);
    state.summary = null;
    afterCartChange(true);
    toast('Agregado al carrito', 'ok', 1800);
  });

  const open = el('button', { class: 'card-open', type: 'button', 'aria-label': `Ver ${p.title}` });
  open.addEventListener('click', () => openProduct(p.id));

  card.append(media, name, prices, add, open);
  return card;
}

function renderSkeletons() {
  const skeleton = (n, target) => {
    const grid = $(target);
    if (!grid) return;
    for (let i = 0; i < n; i++) {
      const c = el('div', { class: 'card skeleton-card' });
      c.innerHTML = `<div class="skeleton" style="aspect-ratio:1/1;border-radius:12px"></div>
        <div class="skeleton sk-line" style="width:85%"></div>
        <div class="skeleton sk-line" style="width:60%"></div>
        <div class="skeleton sk-line" style="width:45%;height:14px;margin-top:10px"></div>
        <div class="skeleton" style="height:34px;border-radius:99px;margin:10px 4px 2px"></div>`;
      grid.append(c);
    }
  };
  skeleton(4, '#newGrid');
  skeleton(10, '#catalogGrid');
}

let cardObserver = null;
function observeCards(root) {
  const cards = $$('.card', root);
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    cards.forEach((c) => c.classList.add('in'));
    return;
  }
  if (!cardObserver) {
    cardObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          cardObserver.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
  }
  cards.forEach((c) => { if (!c.classList.contains('in')) cardObserver.observe(c); });
}

/* ------------------------------------------------------- Detalle de producto */
function setupProductModal() {
  $('#productClose').addEventListener('click', closeProduct);
  $('#productLayer .product-backdrop').addEventListener('click', closeProduct);
}

function openProduct(id) {
  const p = state.products.find((x) => x.id === id);
  if (!p) return;
  state.lastFocus = document.activeElement;

  const layer = $('#productLayer');
  const body = $('#productBody');
  body.innerHTML = '';

  const images = p.images.length ? p.images : [{ thumb: PLACEHOLDER, large: PLACEHOLDER, alt: p.title }];
  let index = 0;

  const gallery = el('div', { class: 'gallery' });
  const main = el('div', { class: 'gallery-main zoomable' });
  const mainImg = el('img', { src: imgSrc(images[0].large || images[0].thumb), alt: p.title, width: '1200', height: '1200' });
  main.append(mainImg);
  if (p.is_new) main.append(el('span', { class: 'gallery-badge', text: 'NUEVO' }));

  const prev = el('button', { class: 'gallery-nav prev', type: 'button', 'aria-label': 'Foto anterior' });
  prev.innerHTML = icon('arrowLeft', 18);
  const next = el('button', { class: 'gallery-nav next', type: 'button', 'aria-label': 'Foto siguiente' });
  next.innerHTML = icon('arrowRight', 18);
  const dots = el('div', { class: 'gallery-dots' });

  const paint = (i) => {
    index = (i + images.length) % images.length;
    mainImg.src = imgSrc(images[index].large || images[index].thumb);
    mainImg.alt = images[index].alt || p.title;
    $$('button', thumbs).forEach((b, k) => b.classList.toggle('on', k === index));
    $$('span', dots).forEach((s, k) => s.classList.toggle('on', k === index));
  };

  if (images.length > 1) {
    main.append(prev, next);
    prev.addEventListener('click', () => paint(index - 1));
    next.addEventListener('click', () => paint(index + 1));
    images.forEach((_, i) => dots.append(el('span', { class: i === 0 ? 'on' : '' })));
    main.append(dots);
  } else {
    prev.remove(); next.remove(); dots.remove();
  }

  // Zoom solo en computador.
  if (matchMedia('(hover:hover) and (pointer:fine)').matches) {
    main.addEventListener('mousemove', (e) => {
      const r = main.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * 100;
      const y = ((e.clientY - r.top) / r.height) * 100;
      mainImg.style.transformOrigin = `${x}% ${y}%`;
      mainImg.style.transform = 'scale(1.85)';
    });
    main.addEventListener('mouseleave', () => {
      mainImg.style.transform = 'scale(1)';
      mainImg.style.transformOrigin = 'center';
    });
  }

  // Swipe en móvil.
  let touchX = null;
  main.addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
  main.addEventListener('touchend', (e) => {
    if (touchX == null || images.length < 2) return;
    const dx = e.changedTouches[0].clientX - touchX;
    if (Math.abs(dx) > 42) paint(index + (dx < 0 ? 1 : -1));
    touchX = null;
  }, { passive: true });

  gallery.append(main);

  const thumbs = el('div', { class: 'thumbs' });
  if (images.length > 1) {
    images.forEach((im, i) => {
      const b = el('button', { type: 'button', class: i === 0 ? 'on' : '', 'aria-label': `Foto ${i + 1}` });
      b.append(el('img', { src: imgSrc(im.thumb), alt: '', loading: 'lazy', width: '48', height: '48' }));
      b.addEventListener('click', () => paint(i));
      thumbs.append(b);
    });
    gallery.append(thumbs);
  }

  const info = el('div', { class: 'product-info' });
  const title = el('h2', { class: 'product-title shine-text', dataset: { text: p.title } });
  title.textContent = p.title;

  const desc = el('p', {
    class: 'product-desc',
    text: p.description || 'Importado directamente por Techno Plus.',
  });

  const priceBox = el('div', { class: 'product-prices' }, [
    el('div', { class: 'price-row' }, [
      el('span', { class: 'lbl', text: 'Precio unidad' }),
      el('span', { class: 'val', text: formatCOP(p.price_unit) }),
    ]),
    el('div', { class: 'price-row wholesale' }, [
      el('span', { class: 'lbl', text: 'Precio mayor' }),
      el('span', { class: 'val', text: formatCOP(p.price_wholesale) }),
    ]),
  ]);

  const qty = { value: 1 };
  const minus = el('button', { type: 'button', 'aria-label': 'Quitar una unidad' });
  minus.innerHTML = icon('minus', 16);
  const plus = el('button', { type: 'button', 'aria-label': 'Agregar una unidad' });
  plus.innerHTML = icon('plus', 16);
  const qtyVal = el('span', { text: '1' });

  const stepper = el('div', { class: 'qty-stepper' }, [minus, qtyVal, plus]);
  const setQty = (n) => {
    qty.value = Math.max(1, Math.min(999, n));
    qtyVal.textContent = String(qty.value);
  };
  minus.addEventListener('click', () => setQty(qty.value - 1));
  plus.addEventListener('click', () => setQty(qty.value + 1));

  const addBtn = el('button', { class: 'btn btn-primary', type: 'button' });
  addBtn.innerHTML = `${icon('cart', 18)}<span>Agregar al carrito</span>`;
  addBtn.addEventListener('click', () => {
    cart.add(p.id, qty.value);
    state.summary = null;
    afterCartChange(true);
    toast(`${qty.value} ${qty.value === 1 ? 'unidad agregada' : 'unidades agregadas'}`, 'ok', 2000);
  });

  const buyBar = el('div', { class: 'buy-bar' }, [stepper, addBtn]);
  info.append(title, desc, priceBox, buyBar);

  body.append(gallery, info);

  layer.classList.add('open');
  document.body.classList.add('no-scroll');
  $('#productClose').focus();

  layer.onclick = (e) => {
    if (e.target === layer) closeProduct();
  };
}

function closeProduct() {
  const layer = $('#productLayer');
  if (!layer.classList.contains('open')) return;
  layer.classList.remove('open');
  if (!$('#cartDrawer').classList.contains('open')) document.body.classList.remove('no-scroll');
  if (state.lastFocus && state.lastFocus.focus) state.lastFocus.focus();
}

/* ------------------------------------------------------------------ Carrito */
function setupCartUI() {
  $('#cartClose').addEventListener('click', closeCart);
  $('#overlay').addEventListener('click', closeCart);
  $('#checkoutForm').addEventListener('submit', submitOrder);
}

function openCart() {
  renderCart();
  $('#cartDrawer').classList.add('open');
  $('#cartDrawer').setAttribute('aria-hidden', 'false');
  $('#overlay').classList.add('is-open');
  document.body.classList.add('no-scroll');
  $('#cartClose').focus();
}

function closeCart(restore = true) {
  $('#cartDrawer').classList.remove('open');
  $('#cartDrawer').setAttribute('aria-hidden', 'true');
  $('#overlay').classList.remove('is-open');
  if (!$('#productLayer').classList.contains('open')) document.body.classList.remove('no-scroll');
  if (restore) $('#cartBtn').focus();
}

function afterCartChange(bounce = false) {
  renderCart();
  updateCartBadge(bounce);
}

function updateCartBadge(bounce) {
  const count = cart.count();
  const badge = $('#cartCount');
  badge.textContent = String(count);
  badge.classList.toggle('hidden', count === 0);
  if (bounce && count > 0) {
    badge.classList.remove('pop');
    void badge.offsetWidth;
    badge.classList.add('pop');
    const btn = $('#cartBtn');
    btn.classList.remove('bounce');
    void btn.offsetWidth;
    btn.classList.add('bounce');
  }
}

function renderCart() {
  const scroll = $('#cartScroll');
  const foot = $('#cartFoot');
  const lines = cart.lines(state.products);
  const total = lines.reduce((s, l) => s + l.subtotal, 0);

  $('#cartHeadCount').textContent = lines.length ? `(${lines.length})` : '';
  $('#cartTotal').textContent = formatCOP(total);
  $('#checkoutForm').classList.toggle('hidden', !lines.length);
  $('.total-row', foot)?.classList.toggle('hidden', !lines.length);
  $('.cart-note', foot)?.classList.toggle('hidden', !lines.length);

  scroll.innerHTML = '';
  if (!lines.length) {
    if (state.summary) {
      scroll.append(summaryCard());
      return;
    }
    scroll.append(el('div', { class: 'cart-empty' }, [
      el('div', { class: 'big', text: '🛒' }),
      el('h3', { text: 'Tu carrito está vacío' }),
      el('p', { class: 'small', text: 'Agrega productos del catálogo para armar tu pedido.' }),
      el('button', { class: 'btn btn-primary', type: 'button', id: 'goCatalog', text: 'Ver productos' }),
    ]));
    $('#goCatalog').addEventListener('click', () => {
      if ($$('.cat-pill').length) selectCategory('all');
      closeCart(false);
    });
    return;
  }

  lines.forEach((line) => {
    const item = el('div', { class: 'cart-item' });
    item.append(el('img', { src: imgSrc(line.product.images[0]?.thumb), alt: '', width: '64', height: '64', loading: 'lazy' }));

    const mid = el('div');
    mid.append(el('div', { class: 'ci-name', text: line.product.title }));
    mid.append(el('span', {
      class: 'ci-tag',
      text: line.wholesale ? 'Precio mayor' : 'Precio unidad',
    }));

    const stepper = el('div', { class: 'qty-mini' });
    const minus = el('button', { type: 'button', 'aria-label': 'Quitar una unidad' });
    minus.innerHTML = icon('minus', 13);
    const plus = el('button', { type: 'button', 'aria-label': 'Agregar una unidad' });
    plus.innerHTML = icon('plus', 13);
    minus.addEventListener('click', () => { cart.setQty(line.product.id, line.qty - 1); afterCartChange(); });
    plus.addEventListener('click', () => { cart.setQty(line.product.id, line.qty + 1); afterCartChange(); });
    stepper.append(minus, el('span', { text: String(line.qty) }), plus);
    mid.append(stepper);
    mid.append(el('div', { class: 'ci-sub' }, [
      document.createTextNode(formatCOP(line.unit) + '  '),
      el('small', { text: `× ${line.qty} = ${formatCOP(line.subtotal)}` }),
    ]));

    const remove = el('button', { class: 'ci-remove', type: 'button', 'aria-label': 'Quitar del carrito' });
    remove.innerHTML = icon('trash', 16);
    remove.addEventListener('click', () => { cart.remove(line.product.id); afterCartChange(); });

    item.append(mid, remove);
    scroll.append(item);
  });

  if (state.summary) scroll.append(summaryCard());
}

function summaryCard() {
  return el('div', { class: 'cart-success' }, [
    el('b', { text: `Pedido ${state.summary.order_code} registrado` }),
    el('span', { text: 'Se abrió WhatsApp con el resumen. Envíalo para confirmar tu pedido.' }),
    el('a', {
      class: 'btn btn-wa', target: '_blank', rel: 'noopener',
      href: whatsappLink(buildWhatsAppText(state.summary), state.settings.whatsapp_number),
      text: 'Abrir WhatsApp',
    }),
  ]);
}

const submitted = { busy: false };

async function submitOrder(e) {
  e.preventDefault();
  if (submitted.busy) return;

  const customer = {
    name: $('#cName').value,
    phone: $('#cPhone').value,
    city: $('#cCity').value,
    address: $('#cAddress').value,
    notes: $('#cNotes').value,
    website: $('#hpWebsite').value,
  };

  const errors = validateCustomer(customer);
  ['name', 'phone', 'city', 'address', 'notes'].forEach((k) => {
    const elErr = $(`#err-${k}`);
    if (elErr) elErr.textContent = errors[k] || '';
    const input = $(`#c${k.charAt(0).toUpperCase()}${k.slice(1)}`);
    input?.classList.toggle('invalid', !!errors[k]);
  });
  if (Object.keys(errors).length) {
    toast('Revisa los datos del formulario', 'err');
    return;
  }

  const btn = $('#checkoutBtn');
  submitted.busy = true;
  btn.disabled = true;
  btn.textContent = 'Registrando pedido…';

  try {
    const backend = await db();
    const summary = await backend.createOrder(
      cart.items.map((i) => ({ id: i.id, quantity: i.qty })),
      { ...customer, phone: normalizePhone(customer.phone) },
    );
    const url = whatsappLink(buildWhatsAppText(summary), state.settings.whatsapp_number);
    state.summary = summary;
    const win = window.open(url, '_blank', 'noopener');
    cart.clear();
    $('#checkoutForm').reset();
    afterCartChange(true);
    if (!win) toast('Permite las ventanas emergentes para abrir WhatsApp', 'info', 5000);
    else toast('Pedido registrado. Envía el mensaje en WhatsApp.', 'ok', 4500);
    $('#cartScroll').scrollTop = 0;
  } catch (err) {
    toast(err.message || 'No se pudo registrar el pedido', 'err', 5000);
  } finally {
    submitted.busy = false;
    btn.disabled = false;
    btn.textContent = 'Finalizar pedido por WhatsApp';
  }
}

/* -------------------------------------------------------------------- Pie */
function renderFooter() {
  const wa = whatsappLink('Hola Techno Plus, quiero hacer un pedido.', state.settings.whatsapp_number);
  $('#footerWa').href = wa;
  $('#footerWa').target = '_blank';
  if (isDemoMode()) $('#demoNote').classList.remove('hidden');
}

/* ------------------------------------------------------------ Teclado/otros */
function setupKeyboard() {
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeSuggest();
      closeProduct();
      closeCart();
    }
  });

  $('#loadMore').addEventListener('click', () => {
    state.page += 1;
    const grid = $('#catalogGrid');
    const list = state.matches || [];
    const start = (state.page - 1) * CONFIG.pageSize;
    const next = list.slice(start, start + CONFIG.pageSize);
    next.forEach((p) => grid.append(productCard(p)));
    observeCards(grid);
    const remaining = list.length - (start + next.length);
    const wrap = $('#loadMoreWrap');
    if (remaining <= 0) wrap.classList.add('hidden');
    else $('#loadMore').textContent = `Ver más (${remaining})`;
  });
}
