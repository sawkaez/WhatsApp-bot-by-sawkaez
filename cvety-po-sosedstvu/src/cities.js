// Города и районы. Список редактируется в cities.json.
import fs from 'node:fs';

const raw = JSON.parse(fs.readFileSync(new URL('./cities.json', import.meta.url), 'utf8'));

/** Ключ для сравнения: без регистра, «ё» = «е». */
export function placeKey(s) {
  return String(s ?? '').toLowerCase().replaceAll('ё', 'е').replace(/[\s-]+/g, ' ').trim();
}

const SMALL = new Set(['на', 'в', 'во', 'под', 'у', 'де', 'и']);

/** Приводит введённое вручную название к аккуратному виду: «нижний  тагил» → «Нижний Тагил». */
export function normalizePlace(s) {
  let t = String(s ?? '')
    .normalize('NFC')
    .replace(/[^\p{L}\p{N} .\-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*-\s*/g, '-')
    .replace(/^[\s.\-]+|[\s\-]+$/g, '');
  t = Array.from(t).slice(0, 40).join('').trim();
  if (!/\p{L}/u.test(t)) return '';
  return t.replace(/[^\s-]+/g, (w, i) => {
    const lw = w.toLowerCase();
    if (i > 0 && SMALL.has(lw)) return lw;
    return lw.charAt(0).toUpperCase() + lw.slice(1);
  });
}

export const cityNames = Object.keys(raw);
const byKey = new Map(cityNames.map((name) => [placeKey(name), { name, districts: raw[name] }]));

/** Город из списка (с районами) или null. */
export function findCity(name) {
  return byKey.get(placeKey(name)) ?? null;
}

/** Канонический вид города: из списка либо аккуратно записанный вручную. */
export function canonCity(input) {
  const n = normalizePlace(input);
  if (!n) return '';
  return findCity(n)?.name ?? n;
}

/** Район: для города из списка — только из его районов, иначе свободный текст. Пусто, если не подходит. */
export function canonDistrict(cityName, input) {
  const city = findCity(cityName);
  if (!city) return normalizePlace(input);
  const k = placeKey(input);
  if (!k) return '';
  return city.districts.find((d) => placeKey(d) === k) ?? '';
}
