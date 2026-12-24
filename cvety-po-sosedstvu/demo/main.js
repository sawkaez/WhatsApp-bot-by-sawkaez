// «Цветы по соседству» одним файлом: те же страницы и правила, что на настоящем сайте,
// но без сервера — объявления хранятся в памяти браузера на этом устройстве.
import * as views from '../src/views.js';
import { TYPES, LISTING_DAYS, validateListing, formatPhone } from '../src/validate.js';
import { cityNames, findCity, canonCity, canonDistrict, placeKey } from '../src/cities.js';

const DAY = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 12;
const KEY = 'cvety-po-sosedstvu-demo-v1';
const FAKE_PHONE = '+70000000000';

// ── Хранилище ───────────────────────────────────────────────────────────────
let memory = null; // если память браузера недоступна, держим всё до закрытия страницы
function load() {
  if (memory) return memory;
  try {
    const s = JSON.parse(window.localStorage.getItem(KEY) || 'null');
    if (s && Array.isArray(s.listings)) return s;
  } catch { /* нет доступа или испорчено — начинаем заново */ }
  return { listings: [], photos: {}, nextId: 100, city: '', district: '', big: false };
}
function save(s) {
  try { window.localStorage.setItem(KEY, JSON.stringify(s)); memory = null; return true; } catch { memory = s; return false; }
}
/** true, если данные действительно записались в память браузера (а не только до закрытия страницы). */
const storageWorks = (() => {
  try { window.localStorage.setItem(KEY + '-test', '1'); window.localStorage.removeItem(KEY + '-test'); return true; } catch { return false; }
})();
function persisted() { return storageWorks && memory === null; }

// ── Примеры объявлений, чтобы лента не была пустой ──────────────────────────
// Картинки вложены в файл при сборке (scripts/build-demo.mjs). Превращаем их в адреса, которые понимает <img>.
function toUrl(dataUrl) {
  try {
    const [head, b64] = dataUrl.split(',');
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    return URL.createObjectURL(new Blob([bytes], { type: head.slice(5, head.indexOf(';')) }));
  } catch { return dataUrl; }
}
const IMAGES = Object.fromEntries(Object.entries(window.CVETY_IMG || {}).map(([name, data]) => [name, toUrl(data)]));

const SEEDS = [
  { id: 1, type: 'sell', title: 'Фиалка узамбарская', description: 'Цветёт почти круглый год. Возраст два года, в горшке.', price: 150, swap_for: '', art: 'violet', age: 2 },
  { id: 2, type: 'swap', title: 'Герань красная', description: 'Пышный куст, цветёт всё лето.', price: null, swap_for: 'на фикус или декабрист', art: 'geranium', age: 5 },
  { id: 6, type: 'sell', title: 'Монстера', description: 'Взрослое растение, листья уже резные.', price: 500, swap_for: '', art: 'monstera', age: 9 },
  { id: 7, type: 'sell', title: 'Орхидея', description: 'Цветёт второй раз за год.', price: 800, swap_for: '', art: 'orchid', age: 15 },
  { id: 3, type: 'gift', title: 'Алоэ', description: 'Отдам в добрые руки.', price: null, swap_for: '', art: 'aloe', age: 26 },
  { id: 8, type: 'swap', title: 'Каланхоэ', description: 'Цветёт оранжевыми шапками.', price: null, swap_for: 'на любое цветущее растение', art: 'kalanchoe', age: 33 },
  { id: 4, type: 'sell', title: 'Рассада помидоров', description: 'Сорт «Бычье сердце», в стаканчиках.', price: 300, swap_for: '', art: 'seedlings', age: 50 },
  { id: 5, type: 'gift', title: 'Декабрист', description: 'Разросся, делюсь отростками.', price: null, swap_for: '', art: 'christmas', age: 74 },
];
const SEED_PHOTOS = Object.fromEntries(SEEDS.map((s) => [`seed${s.id}`, IMAGES['plant-' + s.art] || '']));

/** Примеры «живут» в том городе, который выбрал посетитель. */
function seedRows(s, now) {
  const city = s.city || 'Москва';
  const known = findCity(city);
  return SEEDS.map((x, i) => ({
    ...x, seed: true, mine: false, status: 'active', photo: `seed${x.id}`, phone: FAKE_PHONE,
    city, district: s.district || (known ? known.districts[i % known.districts.length] : ''),
    created_at: now - x.age * 60 * 60 * 1000, expires_at: now + LISTING_DAYS * DAY,
  }));
}
const allRows = (s, now) => [...s.listings, ...seedRows(s, now)];
const findRow = (s, id, now) => allRows(s, now).find((l) => l.id === id) || null;
const photoUrl = (s, name) => SEED_PHOTOS[name] || s.photos[name] || '';

// ── «Сервер» в браузере ─────────────────────────────────────────────────────
function safeNext(next, fallback = '/') {
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//') || /[\\\u0000-\u001F]/.test(next) || next.length > 300) return fallback;
  return next;
}
const withQuery = (path, params) => path + '?' + new URLSearchParams(params);
const page = (html) => ({ html });
const redirect = (to) => ({ redirect: to });
const parseId = (str) => (/^[1-9]\d{0,14}$/.test(str) ? Number(str) : null);

async function photoToDataUrl(blob) {
  const MAX = 1000;
  try {
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * k));
    canvas.height = Math.max(1, Math.round(bmp.height * k));
    const c = canvas.getContext('2d');
    c.fillStyle = '#fff';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/jpeg', 0.8);
    if (url.startsWith('data:image/jpeg')) return url;
  } catch { /* попробуем как есть */ }
  if (!/^image\//.test(blob.type || '')) throw new Error('not an image');
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

async function handle(method, url, form) {
  const u = new URL(url, 'http://local');
  const p = u.pathname;
  const q = u.searchParams;
  const s = load();
  const now = Date.now();
  const city = canonCity(s.city);
  const district = city ? canonDistrict(city, s.district) : '';
  const ctx = { big: !!s.big, city, district, path: safeNext(p + u.search), assetVersion: 'demo' };
  const isLive = (l) => l && l.status === 'active' && l.expires_at > now;
  const gone = () => page(views.gonePage(ctx));
  let m;

  if (method === 'GET') {
    if (p === '/') {
      const recent = allRows(s, now)
        .filter((l) => isLive(l) && (!city || placeKey(l.city) === placeKey(city)) && (!city || !district || placeKey(l.district) === placeKey(district)))
        .sort((a, b) => b.created_at - a.created_at || b.id - a.id).slice(0, 4);
      return page(views.homePage(ctx, { recent }));
    }
    if ((m = /^\/tips\/([a-z]+)$/.exec(p))) { const tip = views.tipPage(ctx, m[1]); if (tip) return page(tip); }
    if (p === '/exchange') return page(views.exchangePage(ctx));
    if (p === '/help') return page(views.helpPage(ctx));
    if (p === '/font') { s.big = q.get('size') === 'big'; save(s); return redirect(safeNext(q.get('next'))); }

    if (p === '/city') {
      const next = safeNext(q.get('next'));
      const known = new Set(cityNames.map(placeKey));
      const extra = [...new Set(s.listings.filter(isLive).map((l) => l.city))].filter((c) => !known.has(placeKey(c))).sort();
      return page(views.cityPage(ctx, { cities: cityNames, extraCities: extra, next, forPosting: next === '/new' || next.startsWith('/new?'), error: q.get('err') ? 'Напишите название города буквами.' : '' }));
    }
    if (p === '/city/set') {
      const next = safeNext(q.get('next'));
      if (q.get('all')) { s.city = ''; s.district = ''; save(s); return redirect(next); }
      const c = canonCity(q.get('city') || '');
      if (!c) return redirect(withQuery('/city', { next, err: '1' }));
      s.city = c; s.district = ''; save(s);
      return redirect(withQuery('/district', { next }));
    }
    if (p === '/district') {
      const next = safeNext(q.get('next'));
      if (!city) return redirect(withQuery('/city', { next }));
      return page(views.districtPage(ctx, { districts: findCity(city)?.districts ?? null, next, forPosting: next === '/new' || next.startsWith('/new?') }));
    }
    if (p === '/district/set') {
      const next = safeNext(q.get('next'));
      if (!city) return redirect(withQuery('/city', { next }));
      s.district = q.get('all') ? '' : canonDistrict(city, q.get('d') || '');
      save(s);
      return redirect(next);
    }

    if (p === '/list') {
      const type = TYPES.includes(q.get('type')) ? q.get('type') : '';
      const pageNo = Math.min(Math.max(parseInt(q.get('page'), 10) || 1, 1), 1000);
      const rows = allRows(s, now)
        .filter((l) => isLive(l) && (!type || l.type === type) && (!city || placeKey(l.city) === placeKey(city)) && (!city || !district || placeKey(l.district) === placeKey(district)))
        .sort((a, b) => b.created_at - a.created_at || b.id - a.id);
      const from = (pageNo - 1) * PAGE_SIZE;
      return page(views.listPage(ctx, { type, items: rows.slice(from, from + PAGE_SIZE), page: pageNo, hasNext: rows.length > from + PAGE_SIZE, now }));
    }

    if ((m = /^\/l\/([^/]+)$/.exec(p))) {
      const l = findRow(s, parseId(m[1]), now);
      if (!l || !(isLive(l) || (l.mine && l.status === 'active'))) return gone();
      return page(views.listingPage(ctx, { l, isOwner: !!l.mine, now }));
    }

    if (p === '/new') {
      const preset = TYPES.includes(q.get('type')) ? q.get('type') : '';
      if (!city) return redirect(withQuery('/city', { next: ctx.path }));
      const last = s.listings.filter((l) => l.mine).sort((a, b) => b.id - a.id)[0];
      return page(views.newPage(ctx, { preset, districts: findCity(city)?.districts ?? null, values: last ? { phone: formatPhone(last.phone) } : {}, nonce: 'demo' }));
    }
    if ((m = /^\/done\/([^/]+)$/.exec(p))) {
      const l = findRow(s, parseId(m[1]), now);
      if (!l || !l.mine || l.status !== 'active') return redirect('/my');
      return page(views.donePage(ctx, { l }));
    }

    if (p === '/my') {
      const flash = { removed: 'Объявление убрано.', renewed: 'Объявление снова показывается на сайте.' }[q.get('ok')] ?? '';
      const items = s.listings.filter((l) => l.mine && l.status === 'active').sort((a, b) => b.created_at - a.created_at || b.id - a.id);
      return page(views.myPage(ctx, { items, now, flash }));
    }
    if ((m = /^\/my\/([^/]+)\/remove$/.exec(p))) {
      const l = findRow(s, parseId(m[1]), now);
      if (!l || !l.mine || l.status !== 'active') return gone();
      return page(views.removeConfirmPage(ctx, { l }));
    }
  }

  if (method === 'POST') {
    if ((m = /^\/l\/([^/]+)\/(phone|report)$/.exec(p))) {
      const l = findRow(s, parseId(m[1]), now);
      if (!isLive(l)) return gone();
      return page(views.listingPage(ctx, { l, isOwner: !!l.mine, now, showPhone: m[2] === 'phone', reported: m[2] === 'report' }));
    }
    if ((m = /^\/my\/([^/]+)\/(remove|renew)$/.exec(p))) {
      const l = s.listings.find((x) => x.id === parseId(m[1]) && x.mine && x.status === 'active');
      if (!l) return gone();
      if (m[2] === 'remove') {
        delete s.photos[l.photo];
        s.listings = s.listings.filter((x) => x !== l);
        save(s);
        return redirect('/my?ok=removed');
      }
      l.created_at = now; l.expires_at = now + LISTING_DAYS * DAY;
      save(s);
      return redirect('/my?ok=renewed');
    }
    if (p === '/new') {
      const body = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string'));
      const file = form.get('photo');
      const hasPhoto = !!file && typeof file !== 'string' && file.size > 0;
      const { values, errors } = validateListing(body, { hasPhoto });
      if (Object.keys(errors).length) return { json: { ok: false, errors } };
      let dataUrl;
      try { dataUrl = await photoToDataUrl(file); } catch {
        return { json: { ok: false, errors: { photo: 'Не получилось прочитать фотографию. Пожалуйста, сделайте или выберите другую.' } } };
      }
      const id = s.nextId++;
      const photo = `p${id}`;
      s.photos[photo] = dataUrl;
      s.listings.push({ id, type: values.type, title: values.title, description: values.description, price: values.price, swap_for: values.swapFor, city: values.city, district: values.district, phone: values.phone, photo, mine: true, status: 'active', created_at: now, expires_at: now + LISTING_DAYS * DAY });
      s.city = values.city;
      if (values.district) s.district = values.district;
      save(s);
      return { json: { ok: true, url: `/done/${id}` } };
    }
  }
  return page(views.messagePage(ctx, { title: 'Такой страницы нет', text: 'Возможно, вы ошиблись адресом. Вернитесь на главную страницу.' }));
}

// ── Показ страниц ───────────────────────────────────────────────────────────
function show(html) {
  const s = load();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const img of doc.querySelectorAll('img[src^="/uploads/"]')) {
    const name = img.getAttribute('src').replace(/^\/uploads\//, '').replace(/(_s)?\.jpg$/, '');
    img.setAttribute('src', photoUrl(s, name));
  }
  for (const a of doc.querySelectorAll('a[href^="/uploads/"]')) a.removeAttribute('href');
  for (const img of doc.querySelectorAll('img[src^="/static/img/"]')) {
    const name = img.getAttribute('src').replace(/^\/static\/img\//, '').replace(/\.webp.*$/, '');
    img.setAttribute('src', IMAGES[name] || '');
  }
  const note = doc.createElement('p');
  note.className = 'demo-note';
  note.textContent = persisted()
    ? 'Это демонстрация сайта. Объявления сохраняются только на этом устройстве, другие люди их не видят.'
    : 'Это демонстрация сайта. Объявления пропадут, когда вы закроете страницу, другие люди их не видят.';
  doc.querySelector('main')?.append(note);
  document.documentElement.className = 'js' + (s.big ? ' big' : '');
  document.title = doc.title;
  document.body.replaceChildren(...[...doc.body.childNodes].map((n) => document.importNode(n, true)));
  window.scrollTo(0, 0);
  window.cvetyInitForm?.();
  window.cvetyInitPage?.();
}

let current = '/';
async function open(path, { push = true } = {}) {
  let res = await handle('GET', path);
  for (let i = 0; res.redirect && i < 10; i++) { path = res.redirect; res = await handle('GET', path); }
  current = path;
  if (push) { try { window.history.pushState({ path }, '', '#' + path); } catch { /* в некоторых окнах просмотра нельзя — обойдёмся */ } }
  show(res.html);
}
async function post(path, form) {
  const res = await handle('POST', path, form);
  if (res.redirect) return open(res.redirect);
  if (res.html) show(res.html);
}

document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey) return;
  const href = a.getAttribute('href');
  if (!href || !href.startsWith('/')) return; // «tel:» и «#main» работают как обычно
  e.preventDefault();
  open(href);
});
document.addEventListener('submit', (e) => {
  const form = e.target;
  if (form.id === 'new-form') return; // пошаговую форму отправляет её собственный скрипт
  e.preventDefault();
  const action = form.getAttribute('action') || current;
  if ((form.getAttribute('method') || 'get').toLowerCase() === 'post') post(action, new FormData(form));
  else open(withQuery(action, [...new FormData(form).entries()].filter(([, v]) => typeof v === 'string')));
});
window.addEventListener('popstate', (e) => open(e.state?.path || decodeURI(window.location.hash.slice(1)) || '/', { push: false }));

// Пошаговая форма отправляет объявление через fetch — отвечаем ей сами, без сети.
window.fetch = async (url, options = {}) => {
  const res = await handle('POST', new URL(String(url), 'http://local').pathname, options.body);
  return { ok: true, status: 200, json: async () => res.json };
};
window.cvetyGo = (url) => open(url);

const start = decodeURI(window.location.hash.slice(1));
open(start.startsWith('/') ? start : '/', { push: false });
