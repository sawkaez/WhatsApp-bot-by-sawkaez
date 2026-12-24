// Рисованные картинки сайта — единый набор, одинаковый на всех телефонах (вместо системных эмодзи).
// Каждая картинка — SVG 120×120 в общей тёплой палитре.

const LEAF = '#4a9a55';
const LEAF_DARK = '#2f7340';
const POT = '#c96a3d';
const POT_DARK = '#a04f2a';
const SUN = '#f6b93b';
const SUN_DARK = '#dc9518';
const PINK = '#e8668f';
const PINK_DARK = '#cc4875';
const VIOLET = '#8d5fc9';
const CREAM = '#fff3dd';
const BROWN = '#5a3a26';
const SKIN = '#f3c7a3';

const n = (x) => Number(x.toFixed(1));
const petals = (cx, cy, ring, count, fill, r) => Array.from({ length: count }, (_, i) => {
  const a = (i / count) * 2 * Math.PI - Math.PI / 2;
  return `<circle cx="${n(cx + ring * Math.cos(a))}" cy="${n(cy + ring * Math.sin(a))}" r="${r}" fill="${fill}"/>`;
}).join('');
const flower = (cx, cy, size, fill, center = SUN) => petals(cx, cy, size, 5, fill, n(size * 0.74)) + `<circle cx="${cx}" cy="${cy}" r="${n(size * 0.58)}" fill="${center}"/>`;

const ART = {
  // Логотип: цветок на светлом круге
  logo: `<circle cx="60" cy="60" r="58" fill="${CREAM}"/>${flower(60, 60, 24, PINK)}`,

  // Купить: корзинка с цветами
  basket: `<path d="M34 62C34 18 86 18 86 62" fill="none" stroke="#a8652b" stroke-width="7" stroke-linecap="round"/>
<path d="M42 62c-12-6-17-17-15-27 12 2 19 14 15 27z" fill="${LEAF}"/><path d="M78 62c12-6 17-17 15-27-12 2-19 14-15 27z" fill="${LEAF}"/><path d="M60 62c-7-11-5-24 0-31 5 7 7 20 0 31z" fill="${LEAF_DARK}"/>
${flower(42, 45, 8, PINK)}${flower(78, 45, 8, VIOLET)}${flower(60, 33, 9, '#ffffff')}
<path d="M26 64h68l-7 36a8 8 0 0 1-8 7H41a8 8 0 0 1-8-7z" fill="#e0a25a"/>
<path d="M31 80h58M34 94h52M46 68l2 38M60 68v38M74 68l-2 38" fill="none" stroke="#c98838" stroke-width="4" stroke-linecap="round"/>
<rect x="20" y="56" width="80" height="13" rx="6.5" fill="#a8652b"/>`,

  // Продать: кошелёк с монетами
  wallet: `<circle cx="44" cy="32" r="16" fill="${SUN}"/><circle cx="44" cy="32" r="9.5" fill="none" stroke="${SUN_DARK}" stroke-width="3"/>
<circle cx="72" cy="26" r="13" fill="${SUN}"/><circle cx="72" cy="26" r="7.5" fill="none" stroke="${SUN_DARK}" stroke-width="3"/>
<rect x="12" y="40" width="90" height="64" rx="14" fill="#b65a34"/>
<path d="M12 56a16 16 0 0 1 16-16h58a16 16 0 0 1 16 16v6H12z" fill="#8f4324"/>
<path d="M24 93h50" stroke="#8f4324" stroke-width="3" stroke-dasharray="6 6" stroke-linecap="round"/>
<rect x="74" y="62" width="38" height="24" rx="12" fill="#e9a24a"/><circle cx="88" cy="74" r="5" fill="${CREAM}"/>`,

  // Обменяться: две руки с горшками
  swap: `<path d="M50 30c6-8 14-8 20 0" fill="none" stroke="${POT_DARK}" stroke-width="4" stroke-linecap="round"/><path d="M63 31h7v-7" fill="none" stroke="${POT_DARK}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M70 42c-6 8-14 8-20 0" fill="none" stroke="${POT_DARK}" stroke-width="4" stroke-linecap="round"/><path d="M57 41h-7v7" fill="none" stroke="${POT_DARK}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M34 54V34" stroke="${LEAF_DARK}" stroke-width="5" stroke-linecap="round"/><path d="M34 50c-7 0-11-4-11-9 7 0 11 3 11 9z" fill="${LEAF}"/>${flower(34, 26, 7, PINK)}
<path d="M86 54c-11-4-15-15-13-24 9 2 15 11 13 24z" fill="${LEAF}"/><path d="M86 54c11-4 15-15 13-24-9 2-15 11-13 24z" fill="${LEAF}"/><path d="M86 54c-6-11-4-24 0-31 4 7 6 20 0 31z" fill="${LEAF_DARK}"/>
<rect x="0" y="82" width="16" height="24" rx="3" fill="${PINK}"/><rect x="104" y="82" width="16" height="24" rx="3" fill="${SUN}"/>
<rect x="10" y="85" width="46" height="17" rx="8.5" fill="${SKIN}"/><rect x="64" y="85" width="46" height="17" rx="8.5" fill="${SKIN}"/>
<path d="M19 58h30l-4 23a4 4 0 0 1-4 3H27a4 4 0 0 1-4-3z" fill="${POT}"/><rect x="16" y="51" width="36" height="10" rx="5" fill="${POT_DARK}"/>
<path d="M71 58h30l-4 23a4 4 0 0 1-4 3H79a4 4 0 0 1-4-3z" fill="${POT}"/><rect x="68" y="51" width="36" height="10" rx="5" fill="${POT_DARK}"/>
<rect x="11" y="68" width="12" height="24" rx="6" fill="${SKIN}"/><rect x="97" y="68" width="12" height="24" rx="6" fill="${SKIN}"/>`,

  // Отдать бесплатно: подарок с бантом
  gift: `<ellipse cx="45" cy="31" rx="16" ry="10" transform="rotate(24 45 31)" fill="${SUN}"/><ellipse cx="75" cy="31" rx="16" ry="10" transform="rotate(-24 75 31)" fill="${SUN}"/>
<ellipse cx="45" cy="31" rx="7" ry="4" transform="rotate(24 45 31)" fill="${SUN_DARK}"/><ellipse cx="75" cy="31" rx="7" ry="4" transform="rotate(-24 75 31)" fill="${SUN_DARK}"/>
<rect x="24" y="56" width="72" height="52" rx="8" fill="${PINK}"/>
<rect x="16" y="42" width="88" height="19" rx="7" fill="${PINK_DARK}"/>
<rect x="53" y="42" width="14" height="66" fill="${SUN}"/>
<circle cx="60" cy="39" r="8" fill="${SUN_DARK}"/>`,

  // Шаг «Фотография»: фотоаппарат
  camera: `<rect x="40" y="24" width="40" height="20" rx="8" fill="#8f4324"/><rect x="18" y="31" width="16" height="10" rx="4" fill="#8f4324"/>
<rect x="10" y="38" width="100" height="66" rx="15" fill="${POT}"/>
<rect x="84" y="47" width="16" height="10" rx="4" fill="${SUN}"/>
<circle cx="60" cy="71" r="25" fill="${CREAM}"/><circle cx="60" cy="71" r="17" fill="${BROWN}"/><circle cx="53" cy="64" r="5" fill="#ffffff" opacity=".75"/>`,

  // Шаг «Название»: цветок в горшке с табличкой
  nametag: `<rect x="87" y="58" width="6" height="48" rx="3" fill="${BROWN}"/>
<rect x="70" y="38" width="42" height="26" rx="6" fill="${CREAM}" stroke="${BROWN}" stroke-width="3"/><path d="M78 47h26M78 55h17" stroke="${BROWN}" stroke-width="3" stroke-linecap="round"/>
<path d="M46 68V44" stroke="${LEAF_DARK}" stroke-width="6" stroke-linecap="round"/><path d="M46 62c-10 0-15-6-15-13 10 0 15 5 15 13z" fill="${LEAF}"/><path d="M46 58c9 0 13-5 13-11-9 0-13 4-13 11z" fill="${LEAF}"/>
${flower(46, 30, 11, PINK)}
<path d="M26 72h40l-5 30a5 5 0 0 1-5 4H36a5 5 0 0 1-5-4z" fill="${POT}"/><rect x="22" y="63" width="48" height="12" rx="6" fill="${POT_DARK}"/>`,

  // Шаг «Цена»: ценник со знаком рубля
  pricetag: `<path d="M60 12l36 30v58a9 9 0 0 1-9 9H33a9 9 0 0 1-9-9V42z" fill="${SUN}"/>
<circle cx="60" cy="37" r="7" fill="${CREAM}"/>
<path d="M60 37C66 14 92 6 104 20" fill="none" stroke="${BROWN}" stroke-width="4" stroke-linecap="round"/>
<path d="M52 96V58h13a10.5 10.5 0 0 1 0 21H44M44 88h19" fill="none" stroke="${BROWN}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`,

  // Шаг «Телефон»: звонящий телефон
  phone: `<path d="M24 44a26 26 0 0 0 0 32M13 35a42 42 0 0 0 0 50M96 44a26 26 0 0 1 0 32M107 35a42 42 0 0 1 0 50" fill="none" stroke="${POT}" stroke-width="5" stroke-linecap="round"/>
<rect x="36" y="8" width="48" height="104" rx="12" fill="${BROWN}"/><rect x="42" y="20" width="36" height="70" rx="4" fill="${CREAM}"/><circle cx="60" cy="101" r="5" fill="${CREAM}"/>
<circle cx="60" cy="55" r="14" fill="${LEAF}"/><path d="M53 50c0 8 5 13 13 13" fill="none" stroke="#ffffff" stroke-width="6" stroke-linecap="round"/>`,

  // «Готово»: цветок с галочкой
  done: `<path d="M60 118V96" stroke="${LEAF_DARK}" stroke-width="6" stroke-linecap="round"/><path d="M60 112c-12 2-20-3-23-11 11-2 20 2 23 11z" fill="${LEAF}"/><path d="M60 112c12 2 20-3 23-11-11-2-20 2-23 11z" fill="${LEAF}"/>
${petals(60, 52, 31, 8, PINK, 16)}<circle cx="60" cy="52" r="27" fill="${LEAF}"/>
<path d="M47 53l9 9 18-19" fill="none" stroke="#ffffff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`,

  // Пусто: горшок с ростком, цветка пока нет
  empty: `<circle cx="60" cy="27" r="16" fill="none" stroke="#d9b594" stroke-width="4" stroke-dasharray="5 8" stroke-linecap="round"/>
<path d="M60 70V55" stroke="${LEAF_DARK}" stroke-width="5" stroke-linecap="round"/><path d="M60 58c-9 0-13-5-13-11 9 0 13 4 13 11z" fill="${LEAF}"/><path d="M60 58c9 0 13-5 13-11-9 0-13 4-13 11z" fill="${LEAF}"/>
<path d="M36 74h48l-6 29a6 6 0 0 1-6 5H48a6 6 0 0 1-6-5z" fill="${POT}"/><rect x="31" y="65" width="58" height="13" rx="6.5" fill="${POT_DARK}"/>`,
};

export const artNames = Object.keys(ART);

/** Готовый SVG-код картинки. Картинки декоративные, поэтому скрыты от программ чтения с экрана. */
export function artSvg(name, className = '') {
  if (!ART[name]) throw new Error(`нет картинки «${name}»`);
  return `<svg class="art${className ? ' ' + className : ''}" viewBox="0 0 120 120" width="120" height="120" aria-hidden="true" focusable="false">${ART[name]}</svg>`;
}
