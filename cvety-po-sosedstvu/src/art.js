// Рисованные картинки сайта — единый набор, одинаковый на всех телефонах.
// Стиль: спокойная природная палитра, у каждой формы светлая и теневая сторона, мягкая тень на земле.
// Здесь то, что рисуется кодом: эмблема, «Готово», «Пусто», веточка. Остальные картинки лежат файлами в public/img.

export const C = {
  leafD: '#2f6b3c', leafM: '#4a8a4f', leafL: '#78b06c', leafXL: '#a9cf97',
  ter: '#c56a3e', terD: '#9f4f2c', terL: '#dd9167', terXL: '#edb894',
  ink: '#3a2c20', wood: '#8a5a2e', woodL: '#b9834a', straw: '#dcaa67', strawL: '#efca92', strawD: '#b57f3d',
  cream: '#fff7e8', paper: '#f3e6cd', white: '#fffdf6', whiteS: '#e9dfca',
  pink: '#dc7890', pinkD: '#b9516c', pinkL: '#f1aab9',
  vio: '#8566bd', vioD: '#62479b', vioL: '#b39bdc',
  yel: '#efb548', yelD: '#cf9226', yelL: '#f8d98c',
  red: '#d2484f', redD: '#a82f3a', redL: '#ec8085',
  skin: '#f0c5a0', skinD: '#d9a37c',
  shadow: '#3b2a1a',
};

export const n = (x) => Number(Number(x).toFixed(1));

/** Тень на земле под предметом. */
export const ground = (cx, cy, rx, ry = rx * 0.14, o = 0.13) => `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}" fill="${C.shadow}" opacity="${o}"/>`;

/** Лист с двумя половинками (тёмной и светлой) и жилкой. Растёт из точки (x, y) в направлении rot (0 — вверх). */
export function leaf(x, y, len, wid, rot, dark = C.leafD, light = C.leafM, vein = true) {
  const l = len, w = wid / 2;
  const right = `C${n(w * 1.15)} ${n(-l * 0.18)} ${n(w * 0.95)} ${n(-l * 0.72)} 0 ${n(-l)}`;
  const left = `C${n(-w * 0.95)} ${n(-l * 0.72)} ${n(-w * 1.15)} ${n(-l * 0.18)} 0 0`;
  return `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(rot)})"><path d="M0 0${right}${left}z" fill="${dark}"/><path d="M0 0${right}z" fill="${light}"/>${vein ? `<path d="M0 ${n(-l * 0.08)}V${n(-l * 0.88)}" stroke="${dark}" stroke-width="${n(Math.max(0.6, wid * 0.06))}" stroke-linecap="round" opacity=".6" fill="none"/>` : ''}</g>`;
}

/** Лист-сердечко (как у плюща и сциндапсуса). Черешок в точке (x, y), кончик — в направлении rot (0 — вниз). */
export function heartLeaf(x, y, len, wid, rot, dark = C.leafD, light = C.leafM) {
  const l = len, w = wid / 2;
  const r = `C${n(w * 0.95)} ${n(l * 0.6)} ${n(w * 1.3)} ${n(l * 0.1)} ${n(w * 0.66)} ${n(-l * 0.06)}C${n(w * 0.32)} ${n(-l * 0.15)} ${n(w * 0.06)} ${n(-l * 0.04)} 0 ${n(l * 0.1)}`;
  const lft = `C${n(-w * 0.06)} ${n(-l * 0.04)} ${n(-w * 0.32)} ${n(-l * 0.15)} ${n(-w * 0.66)} ${n(-l * 0.06)}C${n(-w * 1.3)} ${n(l * 0.1)} ${n(-w * 0.95)} ${n(l * 0.6)} 0 ${n(l)}`;
  return `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(rot)})"><path d="M0 ${n(l)}${r}${lft}z" fill="${dark}"/><path d="M0 ${n(l)}${r}z" fill="${light}"/><path d="M0 ${n(l * 0.14)}V${n(l * 0.9)}" stroke="${dark}" stroke-width="${n(Math.max(0.6, wid * 0.045))}" stroke-linecap="round" opacity=".55" fill="none"/></g>`;
}

/** Цветок из лепестков-капель с тенью у основания и серединкой. */
export function bloom(cx, cy, r, color, shade, { petals = 5, rot = 0, center = C.yel, centerD = C.yelD, width = 0.62 } = {}) {
  const pl = r, pw = r * width;
  const petal = (k) => `M0 0C${n(pw * k)} ${n(-pl * 0.3 * k)} ${n(pw * 0.92 * k)} ${n(-pl * 1.04 * k)} 0 ${n(-pl * k)}C${n(-pw * 0.92 * k)} ${n(-pl * 1.04 * k)} ${n(-pw * k)} ${n(-pl * 0.3 * k)} 0 0z`;
  let out = `<g transform="translate(${n(cx)} ${n(cy)})">`;
  for (let i = 0; i < petals; i++) out += `<path transform="rotate(${n(rot + (i * 360) / petals)})" d="${petal(1)}" fill="${color}"/>`;
  for (let i = 0; i < petals; i++) out += `<path transform="rotate(${n(rot + (i * 360) / petals)})" d="${petal(0.52)}" fill="${shade}" opacity=".5"/>`;
  out += `<circle r="${n(r * 0.24)}" fill="${center}"/><circle r="${n(r * 0.24)}" fill="none" stroke="${centerD}" stroke-width="${n(r * 0.07)}"/><circle cx="${n(-r * 0.07)}" cy="${n(-r * 0.07)}" r="${n(r * 0.07)}" fill="${C.yelL}"/></g>`;
  return out;
}

/** Глиняный горшок: светлая и теневая сторона, ободок с бликом. cx — середина, top — верх ободка. */
export function pot(cx, top, w, h, { body = C.ter, shade = C.terD, light = C.terL, rim = C.ter, rimLight = C.terL } = {}) {
  const tw = w * 0.46, bw = w * 0.33, rh = h * 0.2, rw = w * 0.52, y0 = top + rh * 0.7, y1 = top + h, k = Math.min(4, w * 0.08);
  return `<path d="M${n(cx - tw)} ${n(y0)}L${n(cx - bw)} ${n(y1 - k)}Q${n(cx - bw)} ${n(y1)} ${n(cx - bw + k)} ${n(y1)}H${n(cx + bw - k)}Q${n(cx + bw)} ${n(y1)} ${n(cx + bw)} ${n(y1 - k)}L${n(cx + tw)} ${n(y0)}z" fill="${body}"/>`
    + `<path d="M${n(cx + tw * 0.28)} ${n(y0)}L${n(cx + bw * 0.28)} ${n(y1)}H${n(cx + bw - k)}Q${n(cx + bw)} ${n(y1)} ${n(cx + bw)} ${n(y1 - k)}L${n(cx + tw)} ${n(y0)}z" fill="${shade}" opacity=".55"/>`
    + `<path d="M${n(cx - tw * 0.78)} ${n(y0 + rh * 0.6)}L${n(cx - bw * 0.86)} ${n(y1 - h * 0.16)}" stroke="${light}" stroke-width="${n(w * 0.07)}" stroke-linecap="round" opacity=".7"/>`
    + `<path d="M${n(cx - tw)} ${n(y0)}h${n(tw * 2)}l${n(-tw * 0.03)} ${n(rh * 0.55)}h${n(-tw * 1.94)}z" fill="${shade}" opacity=".45"/>`
    + `<rect x="${n(cx - rw)}" y="${n(top)}" width="${n(rw * 2)}" height="${n(rh)}" rx="${n(rh * 0.38)}" fill="${rim}"/>`
    + `<rect x="${n(cx - rw + rh * 0.3)}" y="${n(top + rh * 0.18)}" width="${n(rw * 1.1)}" height="${n(rh * 0.24)}" rx="${n(rh * 0.12)}" fill="${rimLight}" opacity=".85"/>`
    + `<path d="M${n(cx + rw * 0.35)} ${n(top)}h${n(rw * 0.65 - rh * 0.38)}a${n(rh * 0.38)} ${n(rh * 0.38)} 0 0 1 ${n(rh * 0.38)} ${n(rh * 0.38)}v${n(rh * 0.24)}a${n(rh * 0.38)} ${n(rh * 0.38)} 0 0 1 ${n(-rh * 0.38)} ${n(rh * 0.38)}h${n(-(rw * 0.65 - rh * 0.38))}z" fill="${shade}" opacity=".4"/>`;
}

const stem = (d, w = 2.4, color = C.leafD) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`;

/** Знак рубля линиями: (x, y) — левый нижний угол, s — высота. */

// ── Венок из листьев для страницы «Готово» ──
function wreath(cx, cy, r) {
  let s = '';
  const count = 26;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * 360, rad = (a * Math.PI) / 180;
    const x = cx + r * Math.sin(rad), y = cy - r * Math.cos(rad);
    const out = i % 2 === 0;
    s += leaf(x, y, out ? 19 : 15, out ? 9.5 : 8, a + (out ? 58 : 122), i % 3 ? C.leafD : C.leafM, i % 3 ? C.leafM : C.leafL);
  }
  for (const a of [28, 152, 208, 332]) {
    const rad = (a * Math.PI) / 180;
    s += bloom(cx + r * Math.sin(rad), cy - r * Math.cos(rad), 6.2, a % 3 ? C.pink : C.cream, a % 3 ? C.pinkD : C.whiteS, { rot: a });
  }
  return s;
}

const ART = {
  // Эмблема сайта: цветок с двумя листьями
  logo: { box: '0 0 120 120', body: () => stem('M60 112C60 96 59 84 60 70', 4)
    + leaf(60, 104, 46, 24, -66) + leaf(60, 104, 46, 24, 66, C.leafD, C.leafL)
    + bloom(60, 48, 34, C.ter, C.terD, { petals: 5, width: 0.7 }) },

  // Готово: галочка в венке
  done: { box: '0 0 120 120', body: () => `<circle cx="60" cy="60" r="33" fill="${C.cream}"/>` + wreath(60, 60, 42)
    + `<circle cx="60" cy="60" r="27" fill="${C.leafD}"/><circle cx="60" cy="60" r="27" fill="none" stroke="${C.leafM}" stroke-width="2.500"/>`
    + `<path d="M46.500 61l9.500 9.500 18.500-20" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>` },

  // Пусто: горшок с первым ростком
  empty: { box: '0 0 120 120', body: () => ground(60, 110, 40)
    + `<circle cx="60" cy="22" r="13" fill="none" stroke="${C.strawD}" stroke-width="2.400" stroke-dasharray="3 6" stroke-linecap="round" opacity=".6"/>`
    + stem('M60 70C60 60 59 54 60 46', 2.6)
    + leaf(60, 54, 19, 11, -56) + leaf(60, 50, 19, 11, 56, C.leafD, C.leafL)
    + `<ellipse cx="60" cy="68" rx="20" ry="4" fill="${C.ink}"/>`
    + pot(60, 66, 54, 42) },

  // Веточка возле названия города
  sprig: { box: '0 0 40 24', body: () => stem('M4 20C14 18 26 12 36 4', 1.6) + leaf(12, 18.500, 12, 6.500, 20) + leaf(20, 15, 12, 6.500, 118, C.leafD, C.leafL) + leaf(27, 10.500, 10, 5.500, 28, C.leafM, C.leafL) + leaf(33, 6.500, 8, 4.500, 70, C.leafD, C.leafM) },
};

export const artNames = Object.keys(ART);
const cache = new Map();

/** Готовый SVG-код картинки. Картинки декоративные, поэтому скрыты от программ чтения с экрана. */
export function artSvg(name, className = '') {
  const a = ART[name];
  if (!a) throw new Error(`нет картинки «${name}»`);
  if (!cache.has(name)) cache.set(name, a.body().replace(/(\d)\.(\d)00(?=[^\d])/g, '$1.$2'));
  const [, , w, h] = a.box.split(' ');
  return `<svg class="art${className ? ' ' + className : ''}" viewBox="${a.box}" width="${w}" height="${h}" aria-hidden="true" focusable="false">${cache.get(name)}</svg>`;
}
