import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone, formatPhone, parsePrice, formatPrice, cleanText, validateListing } from '../src/validate.js';
import { normalizePlace, canonCity, canonDistrict, findCity, cityNames, placeKey } from '../src/cities.js';
import { html, raw, esc, humanDate } from '../src/views.js';
import { safeNext } from '../src/app.js';

test('телефон: принимаем привычные способы записи', () => {
  for (const s of ['8 912 345-67-89', '+7 (912) 345-67-89', '89123456789', '79123456789', '9123456789', '8(912)3456789', ' 8-912-345-67-89 ']) {
    assert.equal(normalizePhone(s), '+79123456789', s);
  }
  assert.equal(normalizePhone('8 (495) 123-45-67'), '+74951234567', 'городской с кодом');
});

test('телефон: отклоняем неполные и бессмысленные номера', () => {
  for (const s of ['', '123', '345-67-89', '8 912 345-67-8', '8 912 345-67-890', '+1 212 555 0100 1', 'телефон', '0000000000', '8 111 111-11-11', '8 012 345-67-89', null, undefined]) {
    assert.equal(normalizePhone(s), null, String(s));
  }
});

test('телефон: показываем в привычном виде', () => {
  assert.equal(formatPhone('+79123456789'), '8 (912) 345-67-89');
  assert.equal(formatPhone('мусор'), 'мусор');
});

test('цена: разбор', () => {
  assert.equal(parsePrice('150'), 150);
  assert.equal(parsePrice(' 1 500 '), 1500);
  assert.equal(parsePrice('200 руб.'), 200);
  assert.equal(parsePrice('200р'), 200);
  assert.equal(parsePrice('300 рублей'), 300);
  assert.equal(parsePrice('250₽'), 250);
  assert.equal(parsePrice('150,00'), 150);
  assert.equal(parsePrice('0'), 0);
  for (const s of ['', 'сто', '-5', '1.5', '15e3', '1,5', '12 34 x', null]) assert.equal(parsePrice(s), null, String(s));
});

test('цена: показ с разделителем тысяч', () => {
  assert.equal(formatPrice(150), '150\u00A0₽');
  assert.equal(formatPrice(1500), '1\u00A0500\u00A0₽');
  assert.equal(formatPrice(1000000), '1\u00A0000\u00A0000\u00A0₽');
});

test('текст: убираем лишние пробелы и невидимые символы', () => {
  assert.equal(cleanText('  Фиалка \t  узамбарская \u0000 '), 'Фиалка узамбарская');
  assert.equal(cleanText('a\u202Eb'), 'a b');
  assert.equal(cleanText('строка 1\r\n\r\n\r\n\r\nстрока 2', { multiline: true }), 'строка 1\n\nстрока 2');
});

test('города: аккуратная запись и поиск', () => {
  assert.equal(normalizePlace('  нижний   тагил '), 'Нижний Тагил');
  assert.equal(normalizePlace('комсомольск-на-амуре'), 'Комсомольск-на-Амуре');
  assert.equal(normalizePlace('<b>Тверь</b>'), 'B Тверь B');
  assert.equal(normalizePlace('12345'), '');
  assert.equal(normalizePlace(''), '');
  assert.equal(canonCity('москва'), 'Москва');
  assert.equal(canonCity('РОСТОВ НА ДОНУ'), 'Ростов-на-Дону');
  assert.equal(canonCity('санкт петербург'), 'Санкт-Петербург');
  assert.equal(canonCity('орёл'), 'Орёл');
  assert.equal(placeKey('Орёл'), placeKey('орел'));
  assert.equal(canonDistrict('Москва', 'южный'), 'Южный');
  assert.equal(canonDistrict('Москва', 'Несуществующий'), '');
  assert.equal(canonDistrict('Уфа', 'демский'), 'Дёмский');
  assert.equal(canonDistrict('Тверь', 'заволжский'), 'Заволжский');
  assert.ok(findCity('казань'));
  assert.equal(findCity('Тверь'), null);
});

test('города: в списке нет повторов и пустых районов', () => {
  assert.ok(cityNames.length >= 10);
  for (const name of cityNames) {
    const { districts } = findCity(name);
    assert.ok(districts.length > 0, name);
    assert.equal(new Set(districts.map(placeKey)).size, districts.length, `повтор района: ${name}`);
    assert.equal(canonCity(name), name);
    for (const d of districts) assert.equal(canonDistrict(name, d), d, `${name} / ${d}`);
  }
});

const good = { type: 'sell', title: 'Фиалка', price: '150', city: 'Москва', district: 'Южный', phone: '8 912 345-67-89' };

test('объявление: правильное проходит', () => {
  const { values, errors } = validateListing(good);
  assert.deepEqual(errors, {});
  assert.deepEqual(values, { type: 'sell', title: 'Фиалка', description: '', price: 150, swapFor: '', city: 'Москва', district: 'Южный', phone: '+79123456789' });
});

test('объявление: понятные ошибки', () => {
  const e = (patch, opts) => Object.keys(validateListing({ ...good, ...patch }, opts).errors).sort();
  assert.deepEqual(e({ title: ' ' }), ['title']);
  assert.deepEqual(e({ title: 'я'.repeat(61) }), ['title']);
  assert.deepEqual(e({ title: 'я'.repeat(60) }), []);
  assert.deepEqual(e({ type: 'steal' }), ['type']);
  assert.deepEqual(e({ price: '' }), ['price']);
  assert.deepEqual(e({ price: '0' }), ['price']);
  assert.deepEqual(e({ price: '1000001' }), ['price']);
  assert.deepEqual(e({ price: '1000000' }), []);
  assert.deepEqual(e({ phone: '123' }), ['phone']);
  assert.deepEqual(e({ district: '' }), ['district']);
  assert.deepEqual(e({ district: 'Марс' }), ['district']);
  assert.deepEqual(e({ city: '' }), ['city']);
  assert.deepEqual(e({ description: 'я'.repeat(501) }), ['description']);
  assert.deepEqual(e({}, { hasPhoto: false }), ['photo']);
  assert.deepEqual(e({ city: 'Тверь', district: '' }), [], 'в городе не из списка район необязателен');
  assert.deepEqual(Object.keys(validateListing(undefined).errors).sort(), ['city', 'phone', 'title', 'type']);
  assert.deepEqual(e({ title: ['a', 'b'], phone: { x: 1 } }).includes('phone'), true, 'массивы и объекты вместо строк не роняют проверку');
});

test('объявление: цена нужна только при продаже', () => {
  const gift = validateListing({ ...good, type: 'gift', price: 'мусор' });
  assert.deepEqual(gift.errors, {});
  assert.equal(gift.values.price, null);
  const swap = validateListing({ ...good, type: 'swap', price: '', swap_for: '  на фикус ' });
  assert.deepEqual(swap.errors, {});
  assert.equal(swap.values.price, null);
  assert.equal(swap.values.swapFor, 'на фикус');
  assert.equal(validateListing({ ...good, swap_for: 'x' }).values.swapFor, '', 'при продаже условия обмена не сохраняем');
});

test('шаблоны: всё подставленное экранируется', () => {
  const evil = `<img src=x onerror="alert('1')">&`;
  assert.equal(html`<p title="${evil}">${evil}</p>`.toString(), '<p title="&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;">&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;</p>');
  assert.equal(html`${[html`<b>${'<'}</b>`, '>']}${null}${undefined}${false}${0}`.toString(), '<b>&lt;</b>&gt;0');
  assert.equal(html`${raw('<i>')}`.toString(), '<i>');
  assert.equal(esc(null), '');
});

test('даты: сегодня, вчера, число и месяц', () => {
  const now = Date.UTC(2026, 5, 15, 9, 0, 0);
  assert.equal(humanDate(now - 60_000, now), 'сегодня');
  assert.equal(humanDate(now - 24 * 3600_000, now), 'вчера');
  assert.equal(humanDate(Date.UTC(2026, 4, 1, 12), now), '1 мая');
  // 23:30 по Москве 14 июня — это «вчера» для 12:00 по Москве 15 июня
  assert.equal(humanDate(Date.UTC(2026, 5, 14, 20, 30), now), 'вчера');
  assert.equal(humanDate(Date.UTC(2026, 5, 14, 21, 30), now), 'сегодня');
});

test('возврат после действия: только на свои страницы', () => {
  assert.equal(safeNext('/list?type=sell'), '/list?type=sell');
  for (const bad of ['//evil.example', 'https://evil.example', '/\\evil.example', 'javascript:alert(1)', '', undefined, ['/a'], '/a\nb', '/' + 'a'.repeat(400)]) {
    assert.equal(safeNext(bad), '/', String(bad));
  }
});
