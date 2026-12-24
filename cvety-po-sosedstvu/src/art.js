// Рисованные картинки сайта — единый набор, одинаковый на всех телефонах.
// Стиль: спокойная природная палитра, у каждой формы светлая и теневая сторона, мягкая тень на земле.
// Всё рисуется кодом, без готовых картинок из интернета.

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
const ruble = (x, y, s, color, w) => `<path d="M${n(x + s * 0.22)} ${n(y)}V${n(y - s)}h${n(s * 0.3)}a${n(s * 0.27)} ${n(s * 0.27)} 0 0 1 0 ${n(s * 0.54)}H${n(x)}M${n(x)} ${n(y - s * 0.22)}h${n(s * 0.5)}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

const coin = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.yelD}"/><circle cx="${cx}" cy="${n(cy - r * 0.08)}" r="${n(r * 0.93)}" fill="${C.yel}"/><circle cx="${cx}" cy="${n(cy - r * 0.08)}" r="${n(r * 0.68)}" fill="${C.yelL}" opacity=".55"/>`
  + ruble(cx - r * 0.3, cy + r * 0.38, r * 0.86, C.yelD, n(r * 0.17))
  + `<path d="M${n(cx - r * 0.72)} ${n(cy - r * 0.42)}a${n(r * 0.85)} ${n(r * 0.85)} 0 0 1 ${n(r * 0.62)} ${n(-r * 0.46)}" fill="none" stroke="#fff" stroke-width="${n(r * 0.12)}" stroke-linecap="round" opacity=".7"/>`;

// ── Плетёная корзинка (клетки плетения считаются, чтобы не вылезать за края) ──
function basketBody() {
  const top = 62, bot = 103, half = (y) => 35 - ((y - top) * 9) / (bot - top);
  const rows = [top, 72, 82, 92, bot], cols = 6;
  let cells = '';
  for (let r = 0; r < rows.length - 1; r++) {
    for (let c = 0; c < cols; c++) {
      if ((r + c) % 2) continue;
      const y0 = rows[r], y1 = rows[r + 1], x = (y, i) => 60 - half(y) + (2 * half(y) * i) / cols;
      cells += `<path d="M${n(x(y0, c))} ${y0}L${n(x(y0, c + 1))} ${y0}L${n(x(y1, c + 1))} ${y1}L${n(x(y1, c))} ${y1}z" fill="${C.strawL}"/>`;
    }
  }
  let lines = '';
  for (let i = 1; i < cols; i++) lines += `M${n(60 - half(top) + (2 * half(top) * i) / cols)} ${top}L${n(60 - half(bot) + (2 * half(bot) * i) / cols)} ${bot}`;
  for (const y of rows.slice(1, -1)) lines += `M${n(60 - half(y))} ${y}H${n(60 + half(y))}`;
  return `<path d="M25 ${top}h70l-8 ${bot - top - 4}q-1 6-7 6H40q-6 0-7-6z" fill="${C.straw}"/>${cells}`
    + `<path d="${lines}" fill="none" stroke="${C.strawD}" stroke-width="1.6" opacity=".75"/>`
    + `<path d="M74 ${top}h21l-8 ${bot - top - 4}q-1 6-7 6h-8z" fill="${C.wood}" opacity=".22"/>`;
}
function braid(x0, x1, y, h) {
  let s = `<rect x="${x0}" y="${y}" width="${x1 - x0}" height="${h}" rx="${h / 2}" fill="${C.wood}"/>`;
  for (let x = x0 + 4; x < x1 - 3; x += 5.5) s += `<path d="M${n(x)} ${n(y + h - 1.6)}l3.2 ${n(-h + 3.2)}" stroke="${C.woodL}" stroke-width="1.8" stroke-linecap="round"/>`;
  return s;
}

// ── Рука, держащая горшок снизу. side: 1 — рукав слева, -1 — рукав справа ──
const placed = (cx, y, side, k, body) => `<g transform="translate(${cx} ${y}) scale(${n(k * side)} ${k})">${body}</g>`;
function hand(cx, y, side, sleeve, sleeveD, k = 0.86) {
  return placed(cx, y, side, k,
    `<path d="M-34 2L-62 12V36L-30 22z" fill="${sleeve}"/>`
    + `<path d="M-34 2L-39 4L-35 24L-30 22z" fill="${sleeveD}"/>`
    + `<path d="M-32 3C-20 -1 -8 1 6 1C15 1 21 -3 24 -9C26 -13 31 -11 30 -6C29 6 22 15 8 17C-6 19 -20 21 -30 22z" fill="${C.skin}"/>`
    + `<path d="M-30 22C-20 21 -6 19 8 17C22 15 29 6 30 -6C27 3 20 10 6 12C-8 14 -20 15 -31 15z" fill="${C.skinD}" opacity=".6"/>`);
}
const thumb = (cx, y, side, k = 0.86) => placed(cx, y, side, k,
  `<path d="M-25 6C-27 -6 -25 -18 -20 -21C-15 -23 -13 -17 -15 -8C-16 -2 -14 4 -10 8z" fill="${C.skin}"/><path d="M-21 -18q3 -1 4 3" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round" opacity=".55"/>`);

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

// ── Свисающая ветка для углов шапки ──
function cubic(p, t) {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  const x = a * p[0] + b * p[2] + c * p[4] + d * p[6], y = a * p[1] + b * p[3] + c * p[5] + d * p[7];
  const dx = 3 * u * u * (p[2] - p[0]) + 6 * u * t * (p[4] - p[2]) + 3 * t * t * (p[6] - p[4]);
  const dy = 3 * u * u * (p[3] - p[1]) + 6 * u * t * (p[5] - p[3]) + 3 * t * t * (p[7] - p[5]);
  return { x, y, ang: (Math.atan2(dy, dx) * 180) / Math.PI };
}
function vine() {
  const strands = [
    { p: [-6, 26, 40, 20, 78, 46, 70, 104], ts: [0.12, 0.3, 0.46, 0.62, 0.78, 0.92, 1], size: 30 },
    { p: [22, -8, 70, 6, 128, 12, 150, 62], ts: [0.16, 0.34, 0.5, 0.66, 0.82, 1], size: 28 },
    { p: [90, -8, 130, -2, 178, 6, 206, 28], ts: [0.2, 0.42, 0.64, 0.84, 1], size: 23 },
  ];
  const tones = [[C.leafD, C.leafM], [C.leafM, C.leafL], [C.leafD, C.leafM], [C.leafM, C.leafXL]];
  let stems = '', leaves = '', k = 0;
  for (const s of strands) {
    const p = s.p;
    stems += `<path d="M${p[0]} ${p[1]}C${p[2]} ${p[3]} ${p[4]} ${p[5]} ${p[6]} ${p[7]}" fill="none" stroke="${C.leafD}" stroke-width="2" stroke-linecap="round"/>`;
    s.ts.forEach((t, i) => {
      const q = cubic(p, t), side = i % 2 ? 1 : -1, last = t === 1;
      const size = s.size * (0.72 + ((k * 37) % 30) / 100) * (last ? 0.8 : 1);
      // лист свисает: направление между «вдоль ветки» и «вниз»
      const dir = last ? q.ang - 90 : (q.ang - 90 + side * 58) * 0.62;
      const bx = q.x + side * 2, by = q.y + 3;
      stems += `<path d="M${n(q.x)} ${n(q.y)}L${n(bx)} ${n(by)}" stroke="${C.leafD}" stroke-width="1.6" stroke-linecap="round"/>`;
      const [d, l] = tones[k % tones.length];
      leaves += heartLeaf(bx, by, size, size * 0.86, dir, d, l);
      k++;
    });
  }
  return stems + leaves;
}

const ART = {
  // Эмблема сайта: цветок с двумя листьями
  logo: { box: '0 0 120 120', body: () => stem('M60 112C60 96 59 84 60 70', 4)
    + leaf(60, 104, 46, 24, -66) + leaf(60, 104, 46, 24, 66, C.leafD, C.leafL)
    + bloom(60, 48, 34, C.ter, C.terD, { petals: 5, width: 0.7 }) },

  // Купить: плетёная корзинка с цветами
  basket: { box: '0 0 120 120', body: () => ground(60, 110, 40)
    + `<path d="M33 64C33 14 87 14 87 64" fill="none" stroke="${C.wood}" stroke-width="6.5" stroke-linecap="round"/><path d="M36 58C38 22 80 18 84 52" fill="none" stroke="${C.woodL}" stroke-width="1.8" stroke-linecap="round" opacity=".8"/>`
    + leaf(42, 66, 34, 15, -48) + leaf(78, 66, 34, 15, 48, C.leafD, C.leafL) + leaf(52, 66, 38, 14, -18, C.leafM, C.leafL) + leaf(68, 66, 38, 14, 18) + leaf(60, 66, 30, 12, 0, C.leafM, C.leafL)
    + stem('M50 62C48 52 44 46 40 42M70 62C72 52 77 46 81 42M60 62V34', 1.8)
    + bloom(38, 40, 12, C.pink, C.pinkD, { rot: -14 }) + bloom(82, 40, 12, C.vio, C.vioD, { rot: 20 })
    + bloom(60, 27, 13.5, C.white, C.whiteS, { petals: 8, width: 0.42 })
    + bloom(50, 52, 6.5, C.yel, C.yelD, { center: C.ter, centerD: C.terD }) + bloom(71, 53, 6.5, C.redL, C.red, { rot: 30 })
    + basketBody() + braid(20, 100, 56, 11) },

  // Продать: кошелёк с монетами
  wallet: { box: '0 0 120 120', body: () => ground(58, 109, 46)
    + coin(46, 31, 16) + coin(74, 25, 13)
    + `<rect x="10" y="40" width="92" height="66" rx="13" fill="${C.ter}"/>`
    + `<path d="M10 86h92v7a13 13 0 0 1-13 13H23a13 13 0 0 1-13-13z" fill="${C.terD}" opacity=".5"/>`
    + `<path d="M10 53a13 13 0 0 1 13-13h66a13 13 0 0 1 13 13v8c-22 12-70 12-92 0z" fill="${C.terD}"/>`
    + `<path d="M16 60c22 10 58 10 80 0" fill="none" stroke="${C.terXL}" stroke-width="1.5" stroke-dasharray="4 4" stroke-linecap="round" opacity=".85"/>`
    + `<path d="M17 99h62" fill="none" stroke="${C.terXL}" stroke-width="1.5" stroke-dasharray="4 4" stroke-linecap="round" opacity=".7"/>`
    + `<path d="M23 44h60" stroke="${C.terL}" stroke-width="2" stroke-linecap="round" opacity=".6"/>`
    + `<rect x="72" y="62" width="40" height="24" rx="12" fill="${C.wood}"/><rect x="72" y="62" width="40" height="12" rx="9" fill="${C.woodL}" opacity=".6"/>`
    + `<circle cx="86" cy="74" r="6.5" fill="${C.yelD}"/><circle cx="86" cy="73.200" r="5.4" fill="${C.yelL}"/><circle cx="84.500" cy="71.800" r="1.6" fill="#fff" opacity=".8"/>` },

  // Обменяться: две руки с горшками
  swap: { box: '0 0 120 120', body: () =>
    `<path d="M49 31a13 13 0 0 1 21-3" fill="none" stroke="${C.ter}" stroke-width="3.4" stroke-linecap="round"/><path d="M73 22l-1.500 9.500-9-3.500z" fill="${C.ter}"/>`
    + `<path d="M71 43a13 13 0 0 1-21 3" fill="none" stroke="${C.terD}" stroke-width="3.4" stroke-linecap="round"/><path d="M47 52l1.500-9.500 9 3.500z" fill="${C.terD}"/>`
    + hand(32, 89, 1, C.vio, C.vioD) + hand(88, 89, -1, C.yel, C.yelD)
    + stem('M32 60V36', 2.2) + leaf(32, 54, 15, 8, -58) + leaf(32, 48, 13, 7, 56, C.leafD, C.leafL) + bloom(32, 27, 11.5, C.pink, C.pinkD)
    + leaf(88, 60, 30, 12, -30) + leaf(88, 60, 30, 12, 30, C.leafD, C.leafL) + leaf(88, 60, 37, 12, 0, C.leafM, C.leafL)
    + pot(32, 58, 32, 31) + pot(88, 58, 32, 31)
    + thumb(32, 89, 1) + thumb(88, 89, -1) },

  // Отдать бесплатно: подарок, перевязанный лентой, с веточкой
  gift: { box: '0 0 120 120', body: () => ground(60, 110, 42)
    + `<rect x="22" y="56" width="76" height="52" rx="5" fill="${C.straw}"/><path d="M74 56h24v47a5 5 0 0 1-5 5H74z" fill="${C.strawD}" opacity=".45"/>`
    + `<rect x="52" y="56" width="16" height="52" fill="${C.red}"/><rect x="62" y="56" width="6" height="52" fill="${C.redD}" opacity=".6"/>`
    + `<path d="M22 62h76v5H22z" fill="${C.shadow}" opacity=".14"/>`
    + `<rect x="15" y="43" width="90" height="19" rx="5" fill="${C.strawL}"/><path d="M78 43h22a5 5 0 0 1 5 5v9a5 5 0 0 1-5 5H78z" fill="${C.straw}" opacity=".8"/>`
    + `<rect x="51" y="43" width="18" height="19" fill="${C.red}"/><rect x="63" y="43" width="6" height="19" fill="${C.redD}" opacity=".6"/>`
    + leaf(74, 44, 24, 10, 58) + leaf(72, 43, 19, 9, 28, C.leafM, C.leafL)
    + `<path d="M60 42C50 22 28 16 24 28C20 40 44 44 60 42z" fill="${C.red}"/><path d="M60 42C52 30 38 25 33 31C30 37 46 41 60 42z" fill="${C.redD}"/>`
    + `<path d="M60 42C70 22 92 16 96 28C100 40 76 44 60 42z" fill="${C.red}"/><path d="M60 42C68 30 82 25 87 31C90 37 74 41 60 42z" fill="${C.redD}"/>`
    + `<path d="M56 42l-9 17 8-3 4 7 3-21zM64 42l9 17-8-3-4 7-3-21z" fill="${C.redD}"/>`
    + `<rect x="53" y="35" width="14" height="13" rx="5" fill="${C.redL}"/><rect x="53" y="41" width="14" height="7" rx="3.500" fill="${C.red}"/>` },

  // Шаг «Фотография»: фотоаппарат
  camera: { box: '0 0 120 120', body: () => ground(60, 108, 46)
    + `<rect x="42" y="22" width="36" height="16" rx="5" fill="${C.whiteS}"/><rect x="42" y="22" width="36" height="6" rx="3" fill="${C.white}"/>`
    + `<rect x="16" y="28" width="17" height="9" rx="3.500" fill="${C.ter}"/><rect x="88" y="30" width="12" height="7" rx="2.500" fill="${C.ink}"/>`
    + `<rect x="8" y="35" width="104" height="70" rx="12" fill="${C.ink}"/>`
    + `<path d="M8 47a12 12 0 0 1 12-12h80a12 12 0 0 1 12 12v8H8z" fill="${C.paper}"/><path d="M8 51h104v4H8z" fill="${C.whiteS}"/>`
    + `<path d="M76 55h36v38a12 12 0 0 1-12 12H76z" fill="#000" opacity=".16"/>`
    + `<rect x="84" y="40" width="18" height="9" rx="2.500" fill="${C.yelL}"/><rect x="84" y="40" width="18" height="4" rx="2" fill="#fff" opacity=".7"/>`
    + `<circle cx="22" cy="45" r="3.200" fill="${C.ter}"/>`
    + `<circle cx="60" cy="75" r="27" fill="${C.whiteS}"/><circle cx="60" cy="75" r="23.500" fill="#2a2420"/><circle cx="60" cy="75" r="18" fill="#3f5560"/><circle cx="60" cy="75" r="12" fill="#22323b"/><circle cx="60" cy="75" r="6" fill="#101a20"/>`
    + `<path d="M45 68a17 17 0 0 1 13-11" fill="none" stroke="#fff" stroke-width="3.200" stroke-linecap="round" opacity=".55"/><circle cx="68" cy="83" r="2.600" fill="#fff" opacity=".35"/>` },

  // Шаг «Название»: растение в горшке с табличкой
  nametag: { box: '0 0 120 120', body: () => ground(58, 110, 44)
    + `<path d="M90 60l-2 46h6l-2-46z" fill="${C.wood}"/>`
    + `<rect x="68" y="36" width="46" height="27" rx="4" fill="${C.paper}"/><rect x="68" y="36" width="46" height="27" rx="4" fill="none" stroke="${C.woodL}" stroke-width="2"/><path d="M75 45h31M75 53h20" stroke="${C.ink}" stroke-width="2.200" stroke-linecap="round" opacity=".7"/>`
    + stem('M44 72C44 60 43 50 44 40', 2.6)
    + leaf(44, 68, 24, 12, -62) + leaf(44, 62, 22, 11, 60, C.leafD, C.leafL) + leaf(44, 54, 15, 8, -48, C.leafM, C.leafL)
    + bloom(44, 28, 15, C.pink, C.pinkD, { rot: 8 })
    + pot(44, 70, 44, 38) },

  // Шаг «Цена»: ценник на бечёвке
  pricetag: { box: '0 0 120 120', body: () => ground(60, 110, 30)
    + `<g transform="rotate(-9 60 60)"><path d="M60 14l34 27v57a8 8 0 0 1-8 8H34a8 8 0 0 1-8-8V41z" fill="${C.shadow}" opacity=".14" transform="translate(3 4)"/>`
    + `<path d="M60 14l34 27v57a8 8 0 0 1-8 8H34a8 8 0 0 1-8-8V41z" fill="${C.strawL}"/><path d="M60 14l34 27v57a8 8 0 0 1-8 8H72V23.500z" fill="${C.straw}" opacity=".55"/>`
    + `<path d="M60 20l29 23v54a4 4 0 0 1-4 4H35a4 4 0 0 1-4-4V43z" fill="none" stroke="${C.strawD}" stroke-width="1.200" stroke-dasharray="3 3" opacity=".8"/>`
    + `<circle cx="60" cy="37" r="7.500" fill="${C.woodL}"/><circle cx="60" cy="37" r="4.200" fill="${C.cream}"/>`
    + ruble(46, 92, 36, C.terD, 6.2) + `</g>`
    + `<path d="M55 36C50 16 70 2 86 10C98 16 100 30 92 34" fill="none" stroke="${C.wood}" stroke-width="2.600" stroke-linecap="round"/>`
    + leaf(92, 34, 15, 8, 150) + leaf(92, 34, 12, 7, 100, C.leafM, C.leafL) },

  // Шаг «Телефон»: звонящий телефон
  phone: { box: '0 0 120 120', body: () => ground(60, 112, 28)
    + `<path d="M25 44a24 24 0 0 0 0 30M14 35a40 40 0 0 0 0 48M95 44a24 24 0 0 1 0 30M106 35a40 40 0 0 1 0 48" fill="none" stroke="${C.ter}" stroke-width="4" stroke-linecap="round" opacity=".85"/>`
    + `<rect x="36" y="8" width="48" height="102" rx="11" fill="${C.ink}"/><rect x="74" y="8" width="10" height="102" rx="5" fill="#000" opacity=".2"/>`
    + `<rect x="41" y="18" width="38" height="78" rx="4" fill="${C.cream}"/><rect x="53" y="11.500" width="14" height="3" rx="1.500" fill="#6b5a4a"/><circle cx="60" cy="103" r="3.600" fill="#6b5a4a"/>`
    + `<circle cx="60" cy="42" r="12" fill="${C.paper}"/>` + bloom(60, 42, 9, C.pink, C.pinkD)
    + `<rect x="48" y="60" width="24" height="3.400" rx="1.700" fill="${C.ink}" opacity=".55"/><rect x="52" y="66" width="16" height="2.600" rx="1.300" fill="${C.ink}" opacity=".3"/>`
    + `<circle cx="60" cy="82" r="9" fill="${C.leafM}"/><path d="M55.500 79c0 5 3.500 8.500 8.500 8.500" fill="none" stroke="#fff" stroke-width="3.400" stroke-linecap="round"/>` },

  // «Готово»: венок с галочкой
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

  // Советы: подкормка
  feed: { box: '0 0 120 120', body: () => ground(58, 110, 44)
    + `<path d="M28 34h50l6 70a5 5 0 0 1-5 5H27a5 5 0 0 1-5-5z" fill="${C.paper}"/><path d="M62 34h16l6 70a5 5 0 0 1-5 5H62z" fill="${C.whiteS}"/>`
    + `<path d="M26 22h54l-2 14H28z" fill="${C.strawL}"/><path d="M28 30h50" stroke="${C.strawD}" stroke-width="1.500" stroke-dasharray="3 3"/>`
    + `<rect x="30" y="50" width="46" height="40" rx="5" fill="${C.leafD}"/>`
    + stem('M53 84V68', 2.4, C.cream) + leaf(53, 74, 15, 9, -52, C.leafL, C.leafXL, false) + leaf(53, 70, 15, 9, 52, C.leafXL, C.cream, false)
    + `<circle cx="92" cy="98" r="4.500" fill="${C.wood}"/><circle cx="101" cy="104" r="3.500" fill="${C.woodL}"/><circle cx="88" cy="106" r="3" fill="${C.ink}" opacity=".75"/><circle cx="97" cy="92" r="2.600" fill="${C.woodL}"/>` },

  // Советы: болезни растений
  disease: { box: '0 0 120 120', body: () => ground(56, 110, 40)
    + leaf(22, 100, 92, 58, 32, C.leafM, C.leafL)
    + `<g fill="${C.wood}"><circle cx="46" cy="60" r="4.500"/><circle cx="60" cy="44" r="3.400"/><circle cx="40" cy="78" r="3"/><circle cx="62" cy="64" r="2.600"/><circle cx="72" cy="36" r="2.400"/></g><g fill="${C.yelL}" opacity=".7"><circle cx="46" cy="60" r="7.500"/><circle cx="60" cy="44" r="6"/></g><g fill="${C.wood}"><circle cx="46" cy="60" r="4.500"/><circle cx="60" cy="44" r="3.400"/></g>`
    + `<path d="M88 88l16 17" stroke="${C.wood}" stroke-width="7" stroke-linecap="round"/><path d="M88 88l6 6.500" stroke="${C.ink}" stroke-width="7" stroke-linecap="round"/>`
    + `<circle cx="76" cy="76" r="18" fill="${C.cream}" opacity=".55"/><circle cx="76" cy="76" r="18" fill="none" stroke="${C.ink}" stroke-width="5"/><path d="M65 70a13 13 0 0 1 9-7" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".9"/>` },

  // Советы: пересадка
  repot: { box: '0 0 120 120', body: () => ground(60, 110, 50)
    + stem('M30 74V56', 2.2) + leaf(30, 62, 14, 8, -52) + leaf(30, 58, 14, 8, 52, C.leafD, C.leafL)
    + pot(30, 72, 30, 34)
    + `<path d="M40 44C52 26 72 26 82 42" fill="none" stroke="${C.leafD}" stroke-width="3.600" stroke-linecap="round"/><path d="M87 49l-10.500-2 7-8z" fill="${C.leafD}"/>`
    + `<ellipse cx="84" cy="62" rx="20" ry="4" fill="${C.ink}"/>` + pot(84, 60, 52, 46) },

  // Свисающая ветка для углов шапки
  vine: { box: '0 0 210 130', body: vine },

  // Маленькая веточка для разделителей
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
