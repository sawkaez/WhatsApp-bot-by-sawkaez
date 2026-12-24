// Нарисованные «фотографии» растений для объявлений-примеров в версии одним файлом.
// Настоящих фотографий в примерах нет: это рисунки в том же стиле, что и остальные картинки сайта.
import { C, leaf, bloom, pot, ground, n } from '../src/art.js';

const rad = (deg) => (deg * Math.PI) / 180;
const stem = (d, w = 2.4, color = C.leafD) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`;
const WHITE_POT = { body: '#f3ede2', shade: '#bfb5a3', light: '#ffffff', rim: '#f7f2e9', rimLight: '#ffffff' };
const CUP = { body: '#e9e2d3', shade: '#b9ae99', light: '#fbf7ee', rim: '#efe8da', rimLight: '#ffffff' };

/** Комната: стена, свет из окна, подоконник. */
function scene(wall, glow, body, zoom = 1) {
  if (zoom !== 1) body = `<g transform="translate(120 212) scale(${zoom}) translate(-120 -212)">${body}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">`
    + `<rect width="240" height="240" fill="${wall}"/>`
    + `<path d="M150 0h90v150H178z" fill="${glow}" opacity=".5"/><path d="M0 0h70L40 120H0z" fill="${glow}" opacity=".3"/>`
    + `<rect y="204" width="240" height="36" fill="#f6efe2"/><rect y="204" width="240" height="5" fill="#fffaf0"/><rect y="226" width="240" height="14" fill="#e2d6c1"/>`
    + body + `</svg>`;
}

/** Округлый лист с зубчиками, как у герани и каланхоэ. */
function roundLeaf(x, y, r, dark = C.leafD, light = C.leafM) {
  let s = '';
  for (let i = 0; i < 9; i++) s += `<circle cx="${n(x + r * 0.78 * Math.cos(rad(i * 40)))}" cy="${n(y + r * 0.78 * Math.sin(rad(i * 40)))}" r="${n(r * 0.36)}" fill="${dark}"/>`;
  return s + `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r * 0.86)}" fill="${dark}"/><circle cx="${n(x - r * 0.1)}" cy="${n(y - r * 0.1)}" r="${n(r * 0.66)}" fill="${light}"/>`
    + `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r * 0.4)}" fill="none" stroke="${dark}" stroke-width="${n(r * 0.14)}" opacity=".45"/>`;
}

/** Шапка из мелких цветков. */
function cluster(x, y, r, color, shade, petals = 5) {
  const spots = [[0, 0], [-1, -0.25], [1, -0.2], [-0.5, -0.95], [0.55, -0.9], [-0.6, 0.75], [0.6, 0.8], [0, -0.5]];
  return spots.map(([dx, dy], i) => bloom(x + dx * r * 0.85, y + dy * r * 0.8, r * 0.56, color, shade, { petals, rot: i * 31, width: 0.8 })).join('');
}

const PLANTS = {
  // Узамбарская фиалка: розетка бархатных листьев и фиолетовые цветы
  violet: () => scene('#e9e2d6', '#fbf6ea', ground(120, 210, 62, 7)
    + [-58, 58, -30, 30, 0].map((a, i) => leaf(120, 152, 62, 38, a, '#2c5f38', i % 2 ? '#3f7a47' : '#4b8850')).join('')
    + pot(120, 152, 92, 58, WHITE_POT)
    + [-86, 86].map((a) => leaf(120 + (a < 0 ? -8 : 8), 150, 64, 40, a, '#2c5f38', '#4b8850')).join('')
    + [[94, 108, 0], [146, 110, 40], [120, 92, 20], [106, 130, 60], [136, 132, 10], [120, 112, 33]].map(([x, y, r]) => bloom(x, y, 16, C.vio, C.vioD, { rot: r, width: 0.86 })).join(''), 1.4),

  // Герань: красные шапки цветов над округлыми листьями
  geranium: () => scene('#dfe6dc', '#f6f8ee', ground(120, 210, 62, 7)
    + stem('M120 154C116 120 96 96 84 70M120 154C122 116 126 84 124 56M120 154C128 124 148 104 160 82', 3, C.leafM)
    + roundLeaf(74, 132, 22) + roundLeaf(168, 134, 22, C.leafD, C.leafL) + roundLeaf(100, 146, 20, C.leafD, C.leafL) + roundLeaf(142, 148, 20) + roundLeaf(120, 128, 19)
    + pot(120, 152, 92, 58)
    + cluster(84, 66, 21, C.red, C.redD) + cluster(160, 78, 20, C.red, C.redD) + cluster(124, 50, 22, '#dc5158', C.redD), 1.12),

  // Алоэ: мясистые заострённые листья
  aloe: () => scene('#ece4d4', '#fdf7e8', ground(120, 210, 62, 7)
    + [-62, 62, -40, 40, -20, 20, 0].map((a, i) => leaf(120, 158, 86 + (62 - Math.abs(a)) * 0.6, 22, a, '#4f8a62', i % 2 ? '#74ab7c' : '#86ba8a')
      + [0.3, 0.48, 0.66].map((t, k) => `<circle cx="${n(120 + (86 * t) * Math.sin(rad(a)) + (k % 2 ? 2.5 : -2.5))}" cy="${n(158 - (86 * t) * Math.cos(rad(a)))}" r="1.5" fill="#dcecd2" opacity=".8"/>`).join('')).join('')
    + pot(120, 152, 92, 58), 1.22),

  // Рассада помидоров в стаканчиках
  seedlings: () => scene('#e4e8dc', '#fbfbee', ground(120, 210, 92, 7)
    + [[56, 0], [120, 1], [184, 2]].map(([x, i]) => stem(`M${x} 160C${x - 2} 140 ${x + 3} 124 ${x} ${98 - i * 6}`, 2.6, C.leafM)
      + leaf(x, 140, 26, 14, -62) + leaf(x, 132, 26, 14, 60, C.leafD, C.leafL) + leaf(x, 116, 22, 12, -48, C.leafM, C.leafL) + leaf(x, 110, 22, 12, 50)
      + leaf(x, 98 - i * 6, 18, 11, -22, C.leafM, C.leafL) + leaf(x, 98 - i * 6, 18, 11, 24)
      + `<ellipse cx="${x}" cy="160" rx="20" ry="3.5" fill="${C.ink}"/>` + pot(x, 158, 50, 50, CUP)).join(''), 1.18),

  // Декабрист: свисающие побеги из сегментов и розовые цветы на концах
  christmas: () => {
    let shoots = '';
    [-78, -56, -34, -12, 12, 34, 56, 78].forEach((a0, i) => {
      let x = 120, y = 154, a = a0;
      const bend = a0 < 0 ? -17 : 17;
      for (let k = 0; k < 5; k++) {
        shoots += leaf(x, y, 19, 11, a, C.leafD, i % 2 ? C.leafM : C.leafL, false);
        x += 16 * Math.sin(rad(a)); y -= 16 * Math.cos(rad(a)); a += bend;
      }
      if (i % 3 !== 1) shoots += bloom(x, y, 11, C.pinkD, '#93385a', { petals: 6, rot: a, width: 0.5, center: C.yelL }) + bloom(x, y, 6.5, C.pink, C.pinkD, { petals: 5, rot: a + 30, width: 0.6, center: C.yelL });
    });
    return scene('#e6dfe0', '#fbf5f2', ground(120, 210, 62, 7) + shoots + pot(120, 152, 92, 58, WHITE_POT), 1.3);
  },
};

export const plantNames = Object.keys(PLANTS);
/** SVG-код рисунка растения (квадрат). */
export function plantSvg(name) {
  if (!PLANTS[name]) throw new Error(`нет рисунка «${name}»`);
  return PLANTS[name]();
}
