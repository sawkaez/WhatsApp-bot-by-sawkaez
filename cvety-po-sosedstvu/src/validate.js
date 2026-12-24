// Проверка и приведение в порядок того, что ввёл человек.
import { canonCity, canonDistrict, findCity } from './cities.js';

export const TYPES = ['sell', 'swap', 'gift'];
export const LISTING_DAYS = 30; // сколько дней объявление показывается на сайте
export const LIMITS = { title: 60, description: 500, swapFor: 100, maxPrice: 1_000_000 };

/** Убирает управляющие и невидимые символы, схлопывает пробелы. */
export function cleanText(s, { multiline = false } = {}) {
  let t = String(s ?? '').normalize('NFC').replace(/\r\n?/g, '\n');
  t = t.replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, ' ');
  if (multiline) {
    t = t.split('\n').map((l) => l.replace(/[ \u00A0]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n');
  } else {
    t = t.replace(/\s+/g, ' ');
  }
  return t.trim();
}

const len = (s) => Array.from(s).length;

/** Телефон → «+7XXXXXXXXXX» или null. Принимает «8 912 345-67-89», «+7(912)…», «9123456789». */
export function normalizePhone(input) {
  const d = String(input ?? '').replace(/\D/g, '');
  let ten;
  if (d.length === 11 && (d[0] === '7' || d[0] === '8')) ten = d.slice(1);
  else if (d.length === 10 && !d.startsWith('89')) ten = d; // «89…» из 10 цифр — мобильный с пропущенной цифрой
  else return null;
  if (!/^[3489]/.test(ten)) return null; // в России коды начинаются на 3, 4, 8, 9
  if (/^(\d)\1{9}$/.test(ten)) return null;
  return '+7' + ten;
}

/** «+79123456789» → «8 (912) 345-67-89» — так привычнее читать и диктовать. */
export function formatPhone(p) {
  const m = /^\+7(\d{3})(\d{3})(\d{2})(\d{2})$/.exec(p ?? '');
  return m ? `8 (${m[1]}) ${m[2]}-${m[3]}-${m[4]}` : String(p ?? '');
}

/** Цена в рублях: «150», «1 500 руб.», «200р» → число, иначе null. */
export function parsePrice(input) {
  let s = String(input ?? '').toLowerCase().replace(/[\s\u00A0]/g, '');
  s = s.replace(/(рублей|рубля|рубль|руб\.?|р\.?|₽)$/u, '');
  s = s.replace(/[.,]0{1,2}$/, '');
  if (!/^\d{1,9}$/.test(s)) return null;
  return Number(s);
}

export function formatPrice(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0') + '\u00A0₽';
}

/**
 * Проверяет объявление. Возвращает { values, errors }.
 * errors — { поле: 'понятное сообщение' }; пусто, если всё хорошо.
 */
export function validateListing(body, { hasPhoto = true } = {}) {
  const errors = {};
  const b = body ?? {};
  const type = TYPES.includes(b.type) ? b.type : '';
  if (!type) errors.type = 'Выберите, что вы хотите сделать: продать, обменять или подарить.';

  if (!hasPhoto) errors.photo = 'Добавьте фотографию растения.';

  const title = cleanText(b.title);
  if (len(title) < 2) errors.title = 'Напишите название растения, например: Фиалка.';
  else if (len(title) > LIMITS.title) errors.title = `Название слишком длинное. Напишите короче — до ${LIMITS.title} букв.`;

  const description = cleanText(b.description, { multiline: true });
  if (len(description) > LIMITS.description) errors.description = `Описание слишком длинное. Сократите его до ${LIMITS.description} букв.`;

  let price = null;
  let swapFor = '';
  if (type === 'sell') {
    price = parsePrice(b.price);
    if (price === null) errors.price = 'Напишите цену цифрами, например: 150.';
    else if (price === 0) errors.price = 'Цена не может быть ноль. Если хотите отдать бесплатно, вернитесь и выберите «Подарить».';
    else if (price > LIMITS.maxPrice) errors.price = 'Слишком большая цена. Проверьте, нет ли лишних цифр.';
  } else if (type === 'swap') {
    swapFor = cleanText(b.swap_for);
    if (len(swapFor) > LIMITS.swapFor) errors.swap_for = `Слишком длинно. Напишите короче — до ${LIMITS.swapFor} букв.`;
  }

  const city = canonCity(b.city);
  let district = '';
  if (!city) {
    errors.city = 'Выберите ваш город.';
  } else if (findCity(city)) {
    district = canonDistrict(city, b.district);
    if (!district) errors.district = 'Выберите ваш район из списка.';
  } else {
    district = canonDistrict(city, b.district);
  }

  const phone = normalizePhone(b.phone);
  if (!phone) errors.phone = 'Напишите номер телефона полностью, например: 8 912 345-67-89.';

  return { values: { type, title, description, price, swapFor, city, district, phone }, errors };
}
