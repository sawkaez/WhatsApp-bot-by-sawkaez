// Страницы сайта. Всё, что подставляется в шаблон html`…`, экранируется автоматически.
import { formatPhone, formatPrice, LIMITS, LISTING_DAYS } from './validate.js';
import { artSvg } from './art.js';

class Safe {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}
export const raw = (s) => new Safe(String(s));
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function render(v) {
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  if (v === null || v === undefined || v === false) return '';
  return esc(v);
}
export function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += render(values[i]) + strings[i + 1];
  return new Safe(out);
}

const ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01"/>',
  heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
  swap: '<path d="m17 1 4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="m7 23-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
};
// Картинки-иллюстрации лежат файлами в public/img; для остальных имён рисунок берётся из art.js.
const IMG_V = 1; // увеличьте, если замените файлы картинок, чтобы у посетителей они обновились
const RASTER = {
  basket: ['tile-buy', 900, 600], wallet: ['tile-sell', 900, 600], swap: ['tile-swap', 900, 600], gift: ['tile-gift', 900, 600],
  camera: ['pic-camera', 600, 600], pricetag: ['pic-pricetag', 600, 600], phone: ['pic-phone', 600, 600],
  feed: ['pic-feed', 600, 600], disease: ['pic-disease', 600, 600], repot: ['pic-repot', 600, 600],
  vineL: ['vine-left', 508, 1000], vineR: ['vine-right', 545, 1000],
};
const art = (name, className) => {
  const r = RASTER[name];
  if (!r) return new Safe(artSvg(name, className));
  return new Safe(`<img class="art${className ? ' ' + className : ''}" src="/static/img/${r[0]}.webp?v=${IMG_V}" alt="" width="${r[1]}" height="${r[2]}">`);
};
const icon = (name) => new Safe(`<svg class="ico" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`);

const qs = (params) => {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.set(k, v);
  const s = u.toString();
  return s ? '?' + s : '';
};

export const TYPE_INFO = {
  sell: { badge: 'Продаю', listTitle: 'Цветы на продажу', tab: 'Продают', newTitle: 'Продать растение' },
  swap: { badge: 'Меняю', listTitle: 'Цветы на обмен', tab: 'Меняют', newTitle: 'Обменять растение' },
  gift: { badge: 'Отдаю бесплатно', listTitle: 'Цветы бесплатно', tab: 'Дарят', newTitle: 'Подарить растение' },
};

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MSK = 3 * 60 * 60 * 1000; // показываем даты по московскому времени
export function humanDate(ts, now) {
  const day = (t) => Math.floor((t + MSK) / 86_400_000);
  const diff = day(now) - day(ts);
  if (diff <= 0) return 'сегодня';
  if (diff === 1) return 'вчера';
  const d = new Date(ts + MSK);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export function priceLine(l) {
  if (l.type === 'sell') return formatPrice(l.price);
  if (l.type === 'swap') return 'Обмен';
  return 'Бесплатно';
}

const place = (l) => (l.district ? `${l.city}, ${l.district}` : l.city);

function layout(ctx, { title, body, home = false, noindex = false }) {
  const fontLink = ctx.big
    ? html`<a class="fontbtn" href="/font${qs({ size: 'normal', next: ctx.path })}" aria-label="Текст мельче" title="Текст мельче">А−</a>`
    : html`<a class="fontbtn" href="/font${qs({ size: 'big', next: ctx.path })}" aria-label="Текст крупнее" title="Текст крупнее">А+</a>`;
  return html`<!doctype html>
<html lang="ru"${ctx.big ? raw(' class="big"') : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title ? `${title} — Цветы по соседству` : 'Цветы по соседству — купить, продать, обменять и подарить растения'}</title>
<meta name="description" content="Простой сайт для любителей комнатных и садовых растений: продать, купить, обменять или отдать цветы соседям.">
${noindex ? raw('<meta name="robots" content="noindex">') : ''}
<link rel="stylesheet" href="/static/style.css?v=${ctx.assetVersion}">
<script src="/static/app.js?v=${ctx.assetVersion}"></script>
</head>
<body>
<a class="skip" href="#main">Перейти к содержимому</a>
<header class="top${home ? ' top-home' : ''}">
  ${home ? html`<span class="top-vine top-vine-l">${art('vineL')}</span><span class="top-vine top-vine-r">${art('vineR')}</span>` : ''}
  <a class="brand" href="/">${home ? '' : art('logo', 'brand-logo')}<span class="brand-name">Цветы <span class="brand-2">по соседству</span></span></a>
  ${fontLink}
  ${home ? html`<p class="top-city">${art('sprig', 'sprig')}<span>${ctx.city || 'Растения от соседей'}</span>${art('sprig', 'sprig flip')}</p>` : ''}
</header>
<main id="main">
${home ? '' : html`<p class="homelink"><a class="btn ghost" href="/"><span aria-hidden="true">←</span> На главную</a></p>`}
${body}
</main>
<footer class="bottom">
  <a href="/">Главная</a>
  <a href="/my">Мои объявления</a>
  <a href="/help">Помощь</a>
</footer>
</body>
</html>
`.toString();
}

function locationBar(ctx, next) {
  if (!ctx.city) {
    return html`<section class="loc" aria-label="Ваш город">
      <p class="loc-text">Город не выбран — показываем объявления из всех городов.</p>
      <a class="btn secondary" href="/city${qs({ next })}">${icon('pin')} Выбрать город и район</a>
    </section>`;
  }
  return html`<section class="loc" aria-label="Ваш город">
    <p class="loc-text">Ваш город: <strong>${ctx.city}</strong>${ctx.district ? html`, район: <strong>${ctx.district}</strong>` : html`, <strong>все районы</strong>`}</p>
    <a class="btn secondary" href="/city${qs({ next })}">Изменить город или район</a>
  </section>`;
}

/** Советы по уходу: короткие памятки. */
export const TIPS = {
  podkormka: { name: 'Подкормка', title: 'Подкормка растений', art: 'feed', items: [
    'Подкармливайте весной и летом, когда растение растёт, — раз в две недели.',
    'Осенью и зимой большинству комнатных растений подкормка не нужна.',
    'Разводите удобрение по инструкции на упаковке. Лучше дать меньше, чем больше.',
    'Сначала полейте растение чистой водой и только потом — удобрением.',
    'Не подкармливайте больные и недавно пересаженные растения. Подождите три-четыре недели.',
  ] },
  bolezni: { name: 'Болезни растений', title: 'Болезни растений', art: 'disease', items: [
    'Листья желтеют и опадают, а земля сырая — растение залили. Дайте земле просохнуть и поливайте реже.',
    'Сохнут кончики листьев — слишком сухой воздух. Уберите растение от батареи.',
    'Белый налёт на листьях, похожий на муку, — мучнистая роса. Уберите больные листья и обработайте средством от грибка.',
    'Тонкая паутинка и мелкие светлые точки — паутинный клещ. Вымойте листья под тёплым душем и обработайте средством от клещей.',
    'Липкие листья и мелкие насекомые — тля или щитовка. Протрите листья мыльной водой и смойте.',
    'Заболевшее или новое растение две недели держите отдельно от остальных.',
  ] },
  peresadka: { name: 'Пересадка', title: 'Пересадка растений', art: 'repot', items: [
    'Лучшее время — весна, с марта по май.',
    'Пора пересаживать, если корни выглядывают из отверстий в дне горшка.',
    'Новый горшок берите на два-три сантиметра шире старого, обязательно с отверстиями в дне.',
    'На дно насыпьте керамзит слоем два-три сантиметра.',
    'Достаньте растение вместе с комом земли, поставьте в новый горшок и досыпьте свежей земли по бокам.',
    'Полейте и на неделю уберите от яркого солнца. Месяц не подкармливайте.',
    'Цветущее растение лучше не трогать — дождитесь конца цветения.',
  ] },
};

export function homePage(ctx, { recent = [] } = {}) {
  const tile = (cls, href, picture, name) => html`<a class="tile ${cls}" href="${href}"><span class="tile-pic">${art(picture, 'tile-art')}</span><span class="tile-name">${name}</span></a>`;
  const body = html`
<h1 class="home-title">Что вы хотите сделать?</h1>
<nav class="tiles" aria-label="Главные действия">
  ${tile('tile-buy', '/list?type=sell', 'basket', 'Купить цветы')}
  ${tile('tile-sell', '/new?type=sell', 'wallet', 'Продать цветы')}
  ${tile('tile-swap', '/exchange', 'swap', 'Обменяться цветами')}
  ${tile('tile-gift', '/new?type=gift', 'gift', 'Отдать бесплатно')}
</nav>
${locationBar(ctx, '/')}
${recent.length ? html`<section aria-labelledby="fresh-h">
  <h2 class="rule" id="fresh-h"><span>Свежие объявления</span></h2>
  <ul class="lgrid lgrid-two">${recent.map((l) => card(l, ctx, false))}</ul>
</section>` : ''}
<section class="more" aria-label="Ещё">
  <a class="btn secondary" href="/list?type=gift">${icon('heart')} Взять цветы бесплатно</a>
  <a class="btn secondary" href="/list">${icon('list')} Все объявления</a>
  <a class="btn secondary" href="/my">${icon('user')} Мои объявления</a>
  <a class="btn secondary" href="/help">${icon('help')} Как пользоваться сайтом</a>
</section>
<section aria-labelledby="tips-h">
  <h2 class="rule" id="tips-h"><span>Советы по уходу</span></h2>
  <div class="tip-tiles">
    ${Object.entries(TIPS).map(([slug, t]) => html`<a class="tip-tile" href="/tips/${slug}">${art(t.art, 'tip-art')}<span>${t.name}</span></a>`)}
  </div>
</section>`;
  return layout(ctx, { title: '', body, home: true });
}

/** Страница совета. Возвращает null, если такого совета нет. */
export function tipPage(ctx, slug) {
  const t = Object.hasOwn(TIPS, slug) ? TIPS[slug] : null;
  if (!t) return null;
  const body = html`
<div class="hero">${art(t.art, 'hero-art')}<h1>${t.title}</h1></div>
<section class="card">
  <ul class="steps">${t.items.map((x) => html`<li>${x}</li>`)}</ul>
</section>
<h2 class="rule"><span>Другие советы</span></h2>
<div class="tip-tiles">
  ${Object.entries(TIPS).filter(([k]) => k !== slug).map(([k, o]) => html`<a class="tip-tile" href="/tips/${k}">${art(o.art, 'tip-art')}<span>${o.name}</span></a>`)}
</div>`;
  return layout(ctx, { title: t.title, body });
}

export function exchangePage(ctx) {
  const body = html`
<div class="hero">${art('swap', 'hero-art')}<h1>Обмен цветами</h1></div>
<div class="stack">
  <a class="btn primary big" href="/list?type=swap">${icon('eye')} Посмотреть, что предлагают на обмен</a>
  <a class="btn primary big" href="/new?type=swap">${icon('swap')} Предложить своё растение на обмен</a>
</div>`;
  return layout(ctx, { title: 'Обмен цветами', body });
}

export function cityPage(ctx, { cities, extraCities, next, error, forPosting }) {
  const link = (city) => `/city/set${qs({ city, next })}`;
  const body = html`
<h1>Выберите ваш город</h1>
${error ? html`<p class="alert" role="alert">${error}</p>` : ''}
<ul class="choices">
  ${cities.map((c) => html`<li><a class="btn choice" href="${link(c)}">${c}</a></li>`)}
  ${extraCities.map((c) => html`<li><a class="btn choice" href="${link(c)}">${c}</a></li>`)}
</ul>
<form class="card" method="get" action="/city/set">
  <h2>Моего города нет в списке</h2>
  <label for="custom-city">Напишите название вашего города или посёлка</label>
  <input id="custom-city" name="city" type="text" maxlength="40" autocomplete="address-level2" required>
  <input type="hidden" name="next" value="${next}">
  <button class="btn primary" type="submit">Выбрать этот город</button>
</form>
${forPosting ? '' : html`<p><a class="btn secondary" href="/city/set${qs({ all: 1, next })}">Показывать объявления из всех городов</a></p>`}`;
  return layout(ctx, { title: 'Выбор города', body, noindex: true });
}

export function districtPage(ctx, { districts, next, forPosting }) {
  const link = (d) => `/district/set${qs({ d, next })}`;
  const body = districts
    ? html`
<h1>Выберите ваш район</h1>
<p class="lead">Город: <strong>${ctx.city}</strong></p>
<ul class="choices">
  ${forPosting ? '' : html`<li><a class="btn choice strong" href="/district/set${qs({ all: 1, next })}">Весь город (все районы)</a></li>`}
  ${districts.map((d) => html`<li><a class="btn choice" href="${link(d)}">${d}</a></li>`)}
</ul>
<p><a class="btn ghost" href="/city${qs({ next })}"><span aria-hidden="true">←</span> Выбрать другой город</a></p>`
    : html`
<h1>Ваш район</h1>
<p class="lead">Город: <strong>${ctx.city}</strong></p>
<form class="card" method="get" action="/district/set">
  <label for="custom-district">Напишите ваш район или улицу. Можно не заполнять.</label>
  <input id="custom-district" name="d" type="text" maxlength="40" value="${ctx.district}">
  <input type="hidden" name="next" value="${next}">
  <button class="btn primary" type="submit">Готово</button>
</form>
<p><a class="btn ghost" href="/city${qs({ next })}"><span aria-hidden="true">←</span> Выбрать другой город</a></p>`;
  return layout(ctx, { title: 'Выбор района', body, noindex: true });
}

function card(l, ctx, withPlace = true) {
  // место показываем мелко и только когда оно разное у разных объявлений
  const where = !withPlace || ctx.district ? '' : ctx.city ? l.district : place(l);
  return html`<li>
  <a class="lcard" href="/l/${l.id}">
    <img class="lcard-img" src="/uploads/${l.photo}_s.jpg" alt="" width="480" height="480" loading="lazy">
    <span class="lcard-body">
      <span class="lcard-title">${l.title}</span>
      <span class="lcard-price price-${l.type}">${priceLine(l)}</span>
    </span>
    ${where ? html`<span class="lcard-place">${where}</span>` : ''}
  </a>
</li>`;
}

export function listPage(ctx, { type, items, page, hasNext, now }) {
  const title = type ? TYPE_INFO[type].listTitle : 'Все объявления';
  const self = (p) => `/list${qs({ type, page: p > 1 ? p : undefined })}`;
  const tabs = [['', 'Все'], ['sell', 'Продают'], ['swap', 'Меняют'], ['gift', 'Дарят']];
  const newHref = `/new${qs({ type })}`;
  let empty = '';
  if (!items.length) {
    empty = html`<div class="empty">
      ${art('empty', 'empty-art')}
      <p class="empty-title">${page > 1 ? 'Больше объявлений нет' : 'Пока пусто'}</p>
      ${ctx.city && ctx.district ? html`<p><a class="btn primary" href="/district/set${qs({ all: 1, next: self(1) })}">Показать весь город ${ctx.city}</a></p>` : ''}
      ${ctx.city && !ctx.district ? html`<p><a class="btn primary" href="/city/set${qs({ all: 1, next: self(1) })}">Показать объявления из всех городов</a></p>` : ''}
    </div>`;
  }
  const body = html`
<h1>${title}</h1>
${locationBar(ctx, self(1))}
<nav class="tabs" aria-label="Какие объявления показывать">
  ${tabs.map(([t, name]) => html`<a class="tab${t === (type || '') ? ' on' : ''}" href="/list${qs({ type: t })}"${t === (type || '') ? raw(' aria-current="page"') : ''}>${name}</a>`)}
</nav>
${empty}
${items.length ? html`<ul class="lgrid">${items.map((l) => card(l, ctx))}</ul>` : ''}
${page > 1 || hasNext ? html`<nav class="pager" aria-label="Страницы">
  ${page > 1 ? html`<a class="btn secondary" href="${self(page - 1)}"><span aria-hidden="true">←</span> Назад</a>` : html`<span></span>`}
  <span class="pager-n">Страница ${page}</span>
  ${hasNext ? html`<a class="btn primary" href="${self(page + 1)}">Дальше <span aria-hidden="true">→</span></a>` : html`<span></span>`}
</nav>` : ''}
<p class="after"><a class="btn secondary" href="${newHref}">${icon('plus')} Разместить своё объявление</a></p>`;
  return layout(ctx, { title, body });
}

export function listingPage(ctx, { l, now, isOwner, showPhone, reported, phoneLimited }) {
  let terms;
  if (l.type === 'sell') terms = html`<p class="terms price-sell">${formatPrice(l.price)}</p>`;
  else if (l.type === 'swap') terms = html`<p class="terms price-swap">Обмен</p><p class="swapfor"><strong>На что меняю:</strong> ${l.swap_for || 'по договорённости'}</p>`;
  else terms = html`<p class="terms price-gift">Отдаю бесплатно</p>`;

  let contact;
  if (showPhone) {
    contact = html`<section class="card contact" id="phone" aria-label="Телефон">
      <p class="phone-label">Телефон хозяина растения:</p>
      <p class="phone-number">${formatPhone(l.phone)}</p>
      <a class="btn primary big" href="tel:${l.phone}">${icon('phone')} Позвонить</a>
      <p class="tip"><strong>Будьте осторожны:</strong> не переводите деньги заранее. Платите только при встрече, когда увидите растение.</p>
    </section>`;
  } else {
    contact = html`<section class="card contact" id="phone" aria-label="Телефон">
      ${phoneLimited ? html`<p class="alert" role="alert">Вы посмотрели слишком много телефонов подряд. Подождите немного и попробуйте ещё раз.</p>` : ''}
      <form method="post" action="/l/${l.id}/phone">
        <button class="btn primary big" type="submit">${icon('phone')} Показать телефон</button>
      </form>
    </section>`;
  }

  const body = html`
<article class="listing">
  <a class="photo" href="/uploads/${l.photo}.jpg"><img src="/uploads/${l.photo}.jpg" alt="Фотография: ${l.title}"></a>
  <h1>${l.title}</h1>
  ${terms}
  ${l.description ? html`<p class="descr">${l.description}</p>` : ''}
  <p class="where">${icon('pin')} ${place(l)}</p>
  <p class="when">Размещено ${humanDate(l.created_at, now)}</p>
</article>
${isOwner
    ? html`<section class="card">
        <p><strong>Это ваше объявление.</strong></p>
        <a class="btn secondary" href="/my/${l.id}/remove">Убрать объявление</a>
      </section>`
    : contact}
${isOwner ? '' : reported
    ? html`<p class="note" role="status">Спасибо. Мы проверим это объявление.</p>`
    : html`<form class="report" method="post" action="/l/${l.id}/report">
        <button class="linkbtn" type="submit">Пожаловаться на объявление</button>
      </form>`}
<p class="after"><a class="btn secondary" href="/list${qs({ type: l.type })}"><span aria-hidden="true">←</span> К другим объявлениям</a></p>`;
  return layout(ctx, { title: l.title, body, noindex: showPhone });
}

export function gonePage(ctx) {
  const body = html`
<div class="hero">${art('empty', 'hero-art')}<h1>Этого объявления уже нет</h1></div>
<p><a class="btn primary big" href="/list">Посмотреть другие объявления</a></p>`;
  return layout(ctx, { title: 'Объявления уже нет', body, noindex: true });
}

const NEW_ERR_ORDER = ['photo', 'title', 'description', 'type', 'price', 'swap_for', 'city', 'district', 'phone'];

export function newPage(ctx, { preset, values = {}, errors = {}, districts, nonce, formError }) {
  const v = values;
  const type = v.type || preset || '';
  const errList = NEW_ERR_ORDER.filter((k) => errors[k]).map((k) => errors[k]);
  const fieldErr = (k) => (errors[k] ? html`<p class="field-error" id="err-${k}">${errors[k]}</p>` : '');
  const heading = preset ? TYPE_INFO[preset].newTitle : 'Новое объявление';
  const typeOpt = (t, picture, name) => html`<label class="radio">
      <input type="radio" name="type" value="${t}"${type === t ? raw(' checked') : ''} required>
      <span class="radio-box">${art(picture, 'radio-art')}<span class="radio-name">${name}</span></span>
    </label>`;
  const picture = (name) => html`<div class="step-art">${art(name)}</div>`;

  const body = html`
<h1>${heading}</h1>
<p class="loc-inline" id="loc-inline">Ваш город: <strong>${ctx.city}</strong>. <a href="/city${qs({ next: ctx.path })}">Изменить город</a></p>
${formError ? html`<p class="alert" role="alert">${formError}</p>` : ''}
${errList.length ? html`<div class="alert" role="alert"><p><strong>Пожалуйста, поправьте:</strong></p><ul>${errList.map((e) => html`<li>${e}</li>`)}</ul>${errors.photo ? '' : html`<p>И выберите фотографию ещё раз.</p>`}</div>` : ''}
<p class="wizard-progress js-only" id="progress" aria-live="polite"></p>
<div class="alert js-only" id="step-error" role="alert" hidden></div>
<form id="new-form" class="newform" method="post" action="/new" enctype="multipart/form-data" data-preset="${preset || ''}">
  <input type="hidden" name="nonce" value="${nonce}">
  <input type="hidden" name="city" value="${ctx.city}">

  <fieldset class="step" data-step="photo">
    <legend>Фотография растения</legend>
    ${picture('camera')}
    <div class="js-only stack">
      <label class="btn primary big" for="photo-cam">${icon('camera')} Сделать фотографию</label>
      <input class="vh" id="photo-cam" type="file" accept="image/*" capture="environment" tabindex="-1">
      <label class="btn secondary big" for="photo">${icon('image')} Выбрать готовую фотографию</label>
    </div>
    <label class="no-js-only" for="photo">Выберите фотографию:</label>
    <input class="file" id="photo" name="photo" type="file" accept="image/*" required>
    <p class="photo-status js-only" id="photo-status" role="status"></p>
    <img class="preview js-only" id="preview" alt="Ваша фотография растения" hidden>
    ${fieldErr('photo')}
  </fieldset>

  <fieldset class="step" data-step="title">
    <legend>Название растения</legend>
    ${picture('basket')}
    <label for="title">Как называется растение?</label>
    <p class="hint" id="title-hint">Например: Фиалка</p>
    <input id="title" name="title" type="text" maxlength="${LIMITS.title}" value="${v.title ?? ''}" aria-describedby="title-hint" autocomplete="off" required>
    ${fieldErr('title')}
    <label for="description">Описание — можно не заполнять</label>
    <textarea id="description" name="description" rows="2" maxlength="${LIMITS.description}">${v.description ?? ''}</textarea>
    ${fieldErr('description')}
  </fieldset>

  <fieldset class="step" data-step="type">
    <legend>Что вы хотите сделать?</legend>
    <div class="radios">
      ${typeOpt('sell', 'wallet', 'Продать')}
      ${typeOpt('swap', 'swap', 'Обменять')}
      ${typeOpt('gift', 'gift', 'Подарить')}
    </div>
    ${fieldErr('type')}
  </fieldset>

  <fieldset class="step" data-step="price">
    <legend>Цена</legend>
    ${picture('pricetag')}
    <label for="price">Цена в рублях</label>
    <p class="hint" id="price-hint">Только цифры, например: 150<span class="no-js-only">. Заполняйте, если продаёте.</span></p>
    <div class="price-row"><input id="price" name="price" type="text" inputmode="numeric" maxlength="12" value="${v.price ?? ''}" aria-describedby="price-hint" autocomplete="off"><span class="rub">рублей</span></div>
    ${fieldErr('price')}
  </fieldset>

  <fieldset class="step" data-step="swap">
    <legend>Условия обмена</legend>
    ${picture('swap')}
    <label for="swap_for">На что хотите обменять?</label>
    <p class="hint" id="swap-hint">Можно не заполнять<span class="no-js-only">. Заполняйте, если меняете.</span></p>
    <input id="swap_for" name="swap_for" type="text" maxlength="${LIMITS.swapFor}" value="${v.swap_for ?? ''}" aria-describedby="swap-hint" autocomplete="off">
    ${fieldErr('swap_for')}
  </fieldset>

  <fieldset class="step" data-step="contact">
    <legend>Район и телефон</legend>
    ${picture('phone')}
    ${districts
      ? html`<label for="district">Ваш район</label>
    <select id="district" name="district" required>
      <option value="">— Выберите район —</option>
      ${districts.map((d) => html`<option value="${d}"${(v.district ?? ctx.district) === d ? raw(' selected') : ''}>${d}</option>`)}
    </select>`
      : html`<label for="district">Ваш район — можно не заполнять</label>
    <input id="district" name="district" type="text" maxlength="40" value="${v.district ?? ctx.district}">`}
    ${fieldErr('district')}
    <label for="phone">Ваш телефон</label>
    <p class="hint" id="phone-hint">Например: 8 912 345-67-89</p>
    <input id="phone" name="phone" type="tel" inputmode="tel" maxlength="24" value="${v.phone ?? ''}" aria-describedby="phone-hint" autocomplete="tel" required>
    ${fieldErr('phone')}
  </fieldset>

  <fieldset class="step" data-step="review">
    <legend>Всё верно?</legend>
    <div class="review js-only" id="review"></div>
    <p class="hint">Ваш телефон увидят посетители сайта.</p>
    <button class="btn primary big" id="publish" type="submit">${icon('check')} Опубликовать</button>
  </fieldset>

  <div class="wizard-nav js-only">
    <button class="btn secondary" id="back" type="button"><span aria-hidden="true">←</span> Назад</button>
    <button class="btn primary" id="next" type="button">Дальше <span aria-hidden="true">→</span></button>
  </div>
</form>`;
  return layout(ctx, { title: heading, body, noindex: true });
}

export function donePage(ctx, { l }) {
  const body = html`
<div class="hero hero-done">
  ${art('done', 'hero-art big')}
  <h1>Объявление опубликовано!</h1>
  <p class="lead">«${l.title}» уже видят соседи. Ждите звонка.</p>
</div>
<div class="stack">
  <a class="btn primary big" href="/l/${l.id}">Посмотреть моё объявление</a>
  <a class="btn secondary big" href="/new">Разместить ещё одно</a>
  <a class="btn secondary big" href="/">На главную</a>
</div>`;
  return layout(ctx, { title: 'Объявление опубликовано', body, noindex: true });
}

export function myPage(ctx, { items, now, flash }) {
  const row = (l) => {
    const expired = l.expires_at <= now;
    return html`<li class="card myrow">
    <img class="my-img" src="/uploads/${l.photo}_s.jpg" alt="" width="120" height="120">
    <div class="my-body">
      <p class="my-title">${l.title}</p>
      <p class="my-meta">${TYPE_INFO[l.type].badge}${l.type === 'sell' ? html` · ${formatPrice(l.price)}` : ''}</p>
      ${expired
        ? html`<p class="my-state off">Срок закончился, объявление не показывается.</p>`
        : html`<p class="my-state on">Показывается на сайте.</p>`}
      <div class="my-actions">
        ${expired
          ? html`<form method="post" action="/my/${l.id}/renew"><button class="btn primary" type="submit">Показать снова на ${LISTING_DAYS} дней</button></form>`
          : html`<a class="btn secondary" href="/l/${l.id}">Посмотреть</a>`}
        <a class="btn danger" href="/my/${l.id}/remove">Убрать объявление</a>
      </div>
    </div>
  </li>`;
  };
  const body = html`
<h1>Мои объявления</h1>
${flash ? html`<p class="note ok" role="status">${flash}</p>` : ''}
${items.length
    ? html`<ul class="mylist">${items.map(row)}</ul>`
    : html`<div class="empty">
        ${art('empty', 'empty-art')}
        <p class="empty-title">У вас пока нет объявлений</p>
      </div>`}
<p class="after"><a class="btn primary big" href="/new">${icon('plus')} Разместить объявление</a></p>`;
  return layout(ctx, { title: 'Мои объявления', body, noindex: true });
}

export function removeConfirmPage(ctx, { l }) {
  const body = html`
<h1>Убрать объявление?</h1>
<p class="lead">Объявление «${l.title}» исчезнет с сайта. Вернуть его будет нельзя.</p>
<div class="stack">
  <form method="post" action="/my/${l.id}/remove"><button class="btn danger big" type="submit">Да, убрать</button></form>
  <a class="btn secondary big" href="/my">Нет, оставить</a>
</div>`;
  return layout(ctx, { title: 'Убрать объявление', body, noindex: true });
}

export function helpPage(ctx) {
  const body = html`
<h1>Как пользоваться сайтом</h1>
<section class="card">
  <h2>Как найти цветы</h2>
  <ol class="steps">
    <li>На главной странице нажмите «Купить цветы».</li>
    <li>Нажмите на понравившееся растение.</li>
    <li>Нажмите «Показать телефон» и позвоните хозяину.</li>
  </ol>
</section>
<section class="card">
  <h2>Как разместить объявление</h2>
  <ol class="steps">
    <li>На главной странице нажмите «Продать цветы», «Обменяться цветами» или «Отдать бесплатно».</li>
    <li>Сфотографируйте растение.</li>
    <li>Напишите название.</li>
    <li>Укажите цену, если продаёте.</li>
    <li>Укажите район и ваш телефон.</li>
    <li>Нажмите «Опубликовать».</li>
  </ol>
  <p>Регистрироваться и придумывать пароль не нужно.</p>
</section>
<section class="card">
  <h2>Как убрать объявление</h2>
  <p>Откройте «Мои объявления» с того же телефона или компьютера, с которого размещали, и нажмите «Убрать объявление».</p>
  <p>Через ${LISTING_DAYS} дней объявление скроется само.</p>
</section>
<section class="card">
  <h2>Будьте осторожны</h2>
  <ul class="steps">
    <li>Не переводите деньги заранее. Платите только при встрече.</li>
    <li>Никому не сообщайте данные банковской карты и коды из СМС.</li>
    <li>Встречайтесь днём, в людном месте.</li>
  </ul>
</section>
<p class="after"><a class="btn primary big" href="/">На главную</a></p>`;
  return layout(ctx, { title: 'Помощь', body });
}

export function messagePage(ctx, { title, text, status }) {
  const body = html`
<div class="hero">${art('empty', 'hero-art')}<h1>${title}</h1><p class="lead">${text}</p></div>
<p><a class="btn primary big" href="/">На главную</a></p>`;
  return layout(ctx, { title, body, noindex: true });
}

export function adminPage(ctx, { items, now }) {
  const body = html`
<h1>Все объявления (${items.length})</h1>
<p class="hint">Сначала показаны объявления с жалобами.</p>
<ul class="mylist">
${items.map((l) => html`<li class="card myrow">
  <img class="my-img" src="/uploads/${l.photo}_s.jpg" alt="" width="120" height="120">
  <div class="my-body">
    <p class="my-title"><a href="/l/${l.id}">${l.title}</a></p>
    <p class="my-meta">${TYPE_INFO[l.type].badge} · ${priceLine(l)} · ${place(l)} · ${formatPhone(l.phone)}</p>
    <p class="my-meta">Размещено ${humanDate(l.created_at, now)}${l.expires_at <= now ? ' · срок истёк' : ''} · жалоб: <strong>${l.reports}</strong></p>
    ${l.description ? html`<p class="my-meta">${l.description}</p>` : ''}
    <form method="post" action="/admin/${l.id}/remove"><button class="btn danger" type="submit">Удалить</button></form>
  </div>
</li>`)}
</ul>`;
  return layout(ctx, { title: 'Управление', body, noindex: true });
}
