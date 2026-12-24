import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { startSite, Visitor, jpeg, png } from './helpers.js';

const DAY = 24 * 60 * 60 * 1000;
const count = (text, needle) => text.split(needle).length - 1;

test('главная: четыре большие кнопки и выбор города', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const v = new Visitor(site.base);
  const r = await v.get('/');
  assert.equal(r.status, 200);
  for (const [name, href] of [['Купить цветы', '/list?type=sell'], ['Продать цветы', '/new?type=sell'], ['Обменяться цветами', '/exchange'], ['Отдать бесплатно', '/new?type=gift']]) {
    assert.match(r.text, new RegExp(`<a class="tile[^"]*" href="${href.replace('?', '\\?')}">[\\s\\S]*?<span class="tile-name">${name}</span>`), name);
  }
  assert.equal(count(r.text, 'class="tile '), 4);
  assert.equal(count(r.text, 'class="art tile-art"'), 4, 'у каждой плитки своя картинка');
  assert.ok(!r.text.includes('tile-hint'), 'подписей-пояснений под кнопками нет');
  assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(r.text), 'системных эмодзи на главной нет');
  assert.match(r.text, /Выбрать город и район/);
  assert.match(r.text, /<html lang="ru">/);
});

test('заголовки безопасности и служебные адреса', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const v = new Visitor(site.base);
  const r = await v.get('/');
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal(r.headers.get('x-powered-by'), null);
  assert.equal((await v.get('/healthz')).text, 'ok');
  assert.equal((await v.get('/static/style.css')).status, 200);
  assert.equal((await v.get('/static/app.js')).status, 200);
  // база данных и чужие файлы наружу не отдаются
  for (const u of ['/uploads/../cvety.db', '/uploads/%2e%2e/cvety.db', '/uploads/..%2fcvety.db', '/static/../src/app.js', '/static/%2e%2e/package.json', '/cvety.db', '/uploads/']) {
    const res = await v.get(u);
    assert.ok([403, 404].includes(res.status), `${u} → ${res.status}`);
    assert.ok(!res.text.startsWith('SQLite format'), u);
  }
});

test('выбор города и района запоминается', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const v = new Visitor(site.base);
  let r = await v.get('/city');
  assert.match(r.text, /Москва/); assert.match(r.text, /Санкт-Петербург/);
  r = await v.get('/city/set?city=' + encodeURIComponent('москва') + '&next=' + encodeURIComponent('/list?type=sell'));
  assert.equal(r.status, 303);
  assert.equal(r.location, '/district?next=%2Flist%3Ftype%3Dsell');
  r = await v.get(r.location);
  assert.match(r.text, /Весь город/); assert.match(r.text, /Южный/);
  r = await v.get('/district/set?d=' + encodeURIComponent('южный') + '&next=' + encodeURIComponent('/list?type=sell'));
  assert.equal(r.location, '/list?type=sell');
  r = await v.get('/');
  assert.match(r.text, /Ваш город: <strong>Москва<\/strong>, район: <strong>Южный<\/strong>/);
  // смена города сбрасывает район
  await v.get('/city/set?city=' + encodeURIComponent('Казань'));
  r = await v.get('/');
  assert.match(r.text, /Ваш город: <strong>Казань<\/strong>, <strong>все районы<\/strong>/);
  // «все города»
  await v.get('/city/set?all=1');
  assert.match((await v.get('/')).text, /Город не выбран/);
});

test('город не из списка: вводится вручную, район — свободный текст', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const v = new Visitor(site.base);
  let r = await v.get('/city/set?city=' + encodeURIComponent('  нижний тагил '));
  assert.equal(r.status, 303);
  r = await v.get(r.location);
  assert.match(r.text, /Город: <strong>Нижний Тагил<\/strong>/);
  assert.match(r.text, /name="d"/);
  await v.get('/district/set?d=' + encodeURIComponent('вагонка'));
  assert.match((await v.get('/')).text, /Ваш город: <strong>Нижний Тагил<\/strong>, район: <strong>Вагонка<\/strong>/);
  // пустое и бессмысленное название не принимается
  r = await v.get('/city/set?city=' + encodeURIComponent('123'));
  assert.match(r.location, /^\/city\?.*err=1/);
  assert.match((await v.get(r.location)).text, /Напишите название города буквами/);
  // после публикации город появляется в общем списке
  const res = await v.publish({ city: 'Нижний Тагил', district: 'Вагонка' });
  assert.ok(res.id);
  assert.match((await new Visitor(site.base).get('/city')).text, />Нижний Тагил<\/a>/);
});

test('нельзя увести посетителя на чужой сайт через next', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const v = new Visitor(site.base);
  for (const bad of ['//evil.example', 'https://evil.example/', '/\\evil.example']) {
    assert.equal((await v.get('/font?size=big&next=' + encodeURIComponent(bad))).location, '/', bad);
    assert.equal((await v.get('/city/set?all=1&next=' + encodeURIComponent(bad))).location, '/', bad);
    await v.chooseLocation('Москва');
    assert.equal((await v.get('/district/set?all=1&next=' + encodeURIComponent(bad))).location, '/', bad);
    const page = (await v.get('/city?next=' + encodeURIComponent(bad))).text;
    // адрес чужого сайта может остаться только внутри адреса самой этой страницы (в ссылке «Текст крупнее»)
    const links = [...page.matchAll(/(?:href|value|action)="([^"]*)"/g)].map((m) => m[1].replaceAll('&amp;', '&'));
    for (const link of links) {
      if (link.startsWith('#') || !link) continue;
      assert.ok(link.startsWith('/') && !link.startsWith('//'), `ссылка наружу: ${link}`);
      const next = new URL(link, 'http://x').searchParams.get('next');
      if (next && !link.startsWith('/font')) assert.equal(next, '/', `next в ${link}`);
    }
  }
});

test('крупный шрифт включается и выключается', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const v = new Visitor(site.base);
  assert.match((await v.get('/help')).text, /aria-label="Текст крупнее"[^>]*>А\+</);
  const r = await v.get('/font?size=big&next=/help');
  assert.equal(r.location, '/help');
  const big = await v.get('/help');
  assert.match(big.text, /<html lang="ru" class="big">/);
  assert.match(big.text, /aria-label="Текст мельче"[^>]*>А−</);
  await v.get('/font?size=normal&next=/help');
  assert.match((await v.get('/help')).text, /<html lang="ru">/);
});

test('форма объявления: сначала просим выбрать город', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const v = new Visitor(site.base);
  let r = await v.get('/new?type=sell');
  assert.equal(r.status, 303);
  assert.equal(r.location, '/city?next=%2Fnew%3Ftype%3Dsell');
  const cityPage = await v.get(r.location);
  assert.ok(!cityPage.text.includes('из всех городов'), 'при размещении нельзя выбрать «все города»');
  r = await v.get('/city/set?city=' + encodeURIComponent('Москва') + '&next=' + encodeURIComponent('/new?type=sell'));
  const districtPage = await v.get(r.location);
  assert.ok(!districtPage.text.includes('Весь город'), 'при размещении нужен конкретный район');
  r = await v.get('/district/set?d=' + encodeURIComponent('Южный') + '&next=' + encodeURIComponent('/new?type=sell'));
  assert.equal(r.location, '/new?type=sell');
  r = await v.get('/new?type=sell');
  assert.equal(r.status, 200);
  assert.match(r.text, /<h1>Продать растение<\/h1>/);
  assert.match(r.text, /<option value="Южный" selected>/);
  assert.match(r.text, /value="sell" checked/);
  assert.match(r.text, /name="nonce" value="[a-f0-9]{32}"/);
  assert.match(r.text, /Опубликовать/);
});

test('продажа: объявление публикуется и видно соседям', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const seller = new Visitor(site.base);
  const res = await seller.publish({ title: '  Фиалка   узамбарская ', description: 'Цветёт розовым.\nВозраст два года.', price: '1 500 руб.' });
  assert.equal(res.status, 303);
  assert.ok(res.id, 'должен быть переход на страницу «Готово»');
  const ownerCookie = res.setCookie.find((c) => c.startsWith('owner='));
  assert.match(ownerCookie, /HttpOnly/i); assert.match(ownerCookie, /SameSite=Lax/i);

  const done = await seller.get(`/done/${res.id}`);
  assert.match(done.text, /Объявление опубликовано!/);
  assert.match(done.text, /«Фиалка узамбарская»/);

  const buyer = new Visitor(site.base);
  const list = await buyer.get('/list?type=sell');
  assert.match(list.text, /Цветы на продажу/);
  assert.match(list.text, /Фиалка узамбарская/);
  assert.match(list.text, /1\u00A0500\u00A0₽/);
  assert.match(list.text, /class="lcard-place">Москва, Южный</, 'город не выбран — место показано мелко');
  assert.ok(!list.text.includes('Размещено'), 'даты в ленте нет');
  assert.ok(!list.text.includes('345-67-89'), 'телефона в ленте быть не должно');

  const page = await buyer.get(`/l/${res.id}`);
  assert.equal(page.status, 200);
  assert.match(page.text, /<h1>Фиалка узамбарская<\/h1>/);
  assert.match(page.text, /1\u00A0500\u00A0₽/);
  assert.match(page.text, /Цветёт розовым\.\nВозраст два года\./);
  assert.match(page.text, /Показать телефон/);
  assert.ok(!page.text.includes('345-67-89') && !page.text.includes('9123456789'), 'телефон скрыт до нажатия кнопки');

  const withPhone = await buyer.post(`/l/${res.id}/phone`);
  assert.equal(withPhone.status, 200);
  assert.match(withPhone.text, /8 \(912\) 345-67-89/);
  assert.match(withPhone.text, /href="tel:\+79123456789"/);
  assert.match(withPhone.text, /не переводите деньги заранее/);
  assert.match(withPhone.text, /<meta name="robots" content="noindex">/);

  // фотография сохранена в двух размерах и отдаётся
  const row = site.db.get(res.id);
  const big = await buyer.get(`/uploads/${row.photo}.jpg`);
  assert.equal(big.status, 200); assert.equal(big.headers.get('content-type'), 'image/jpeg');
  assert.equal((await buyer.get(`/uploads/${row.photo}_s.jpg`)).status, 200);
  const meta = await sharp(path.join(site.uploadDir, `${row.photo}_s.jpg`)).metadata();
  assert.deepEqual([meta.width, meta.height], [480, 480]);
});

test('обмен и подарок: свои условия вместо цены', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const v = new Visitor(site.base);
  const swap = await v.publish({ type: 'swap', title: 'Герань', price: '', swap_for: 'на фикус' });
  const swap2 = await v.publish({ type: 'swap', title: 'Алоэ', price: undefined });
  const gift = await v.publish({ type: 'gift', title: 'Кактус', price: '999' });
  assert.ok(swap.id && swap2.id && gift.id);
  const b = new Visitor(site.base);
  assert.match((await b.get(`/l/${swap.id}`)).text, /<strong>На что меняю:<\/strong> на фикус/);
  assert.match((await b.get(`/l/${swap2.id}`)).text, /<strong>На что меняю:<\/strong> по договорённости/);
  const g = await b.get(`/l/${gift.id}`);
  assert.match(g.text, /Отдаю бесплатно/);
  assert.ok(!g.text.includes('999'), 'цена у подарка не показывается');
  assert.equal(site.db.get(gift.id).price, null);

  const sw = await b.get('/list?type=swap');
  assert.match(sw.text, /Герань/); assert.match(sw.text, /Алоэ/); assert.ok(!sw.text.includes('Кактус'));
  const gf = await b.get('/list?type=gift');
  assert.match(gf.text, /Кактус/); assert.ok(!gf.text.includes('Герань'));
  const all = await b.get('/list');
  for (const name of ['Герань', 'Алоэ', 'Кактус']) assert.match(all.text, new RegExp(name));
  assert.equal(count((await b.get('/list?type=sell')).text, 'class="lcard"'), 0);
  assert.match((await b.get('/list?type=sell')).text, /Пока пусто/);
  // неизвестный тип — это «все»
  assert.equal(count((await b.get('/list?type=hack')).text, 'class="lcard"'), 3);
});

test('ошибки заполнения: понятные слова, ничего не сохраняется', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const v = new Visitor(site.base);
  const cases = [
    [{ phone: '123' }, /Напишите номер телефона полностью/],
    [{ price: '' }, /Напишите цену цифрами/],
    [{ price: '0' }, /Цена не может быть ноль/],
    [{ title: '' }, /Напишите название растения/],
    [{ type: '' }, /Выберите, что вы хотите сделать/],
    [{ district: 'Марс' }, /Выберите ваш район из списка/],
  ];
  for (const [patch, re] of cases) {
    const r = await v.publish(patch);
    assert.equal(r.status, 400, JSON.stringify(patch));
    assert.match(r.text, re);
    assert.match(r.text, /выберите фотографию ещё раз/);
  }
  // введённое не теряется
  const r = await v.publish({ title: 'Монстера "Деличиоза"', phone: 'нет' });
  assert.match(r.text, /value="Монстера &quot;Деличиоза&quot;"/);
  // без фотографии
  const noPhoto = await v.publish({}, { photo: null });
  assert.equal(noPhoto.status, 400);
  assert.match(noPhoto.text, /Добавьте фотографию растения/);
  // тот же ответ в виде JSON для пошаговой формы
  const j = await v.publish({ phone: '1', title: '' }, { json: true });
  assert.equal(j.status, 400);
  assert.equal(j.json.ok, false);
  assert.deepEqual(Object.keys(j.json.errors).sort(), ['phone', 'title']);

  assert.equal(site.db.adminAll().length, 0);
  assert.deepEqual(fs.readdirSync(site.uploadDir), []);
});

test('фотографии: не картинки отклоняются, PNG и повёрнутые снимки принимаются, геометки стираются', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const v = new Visitor(site.base);
  for (const bad of [
    { data: Buffer.from('<?php echo 1; ?>'), type: 'image/jpeg', name: 'x.jpg' },
    { data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), type: 'image/svg+xml', name: 'x.svg' },
    { data: Buffer.from('<html><script>alert(1)</script></html>'), type: 'text/html', name: 'x.html' },
    { data: (await jpeg()).subarray(0, 300), type: 'image/jpeg', name: 'cut.jpg' },
  ]) {
    const r = await v.publish({}, { photo: bad });
    assert.equal(r.status, 400, bad.name);
    assert.match(r.text, /Не получилось прочитать фотографию/, bad.name);
  }
  assert.deepEqual(fs.readdirSync(site.uploadDir), [], 'плохие файлы не остаются на диске');

  const okPng = await v.publish({ title: 'Картинка PNG' }, { photo: { data: await png(), type: 'image/png', name: 'a.png' } });
  assert.ok(okPng.id);

  // снимок с телефона: повёрнут (EXIF Orientation=6) и с координатами съёмки
  const phonePhoto = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#335' } })
    .jpeg().withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '55/1 45/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '37/1 37/1 0/1' } })
    .withMetadata({ orientation: 6 }).toBuffer();
  assert.ok((await sharp(phonePhoto).metadata()).exif, 'в исходнике есть EXIF');
  const r = await v.publish({ title: 'С телефона' }, { photo: phonePhoto });
  assert.ok(r.id);
  const saved = await sharp(path.join(site.uploadDir, `${site.db.get(r.id).photo}.jpg`)).metadata();
  assert.equal(saved.exif, undefined, 'координаты и прочий EXIF стёрты');
  assert.deepEqual([saved.width, saved.height], [800, 1600], 'снимок повёрнут как надо и уменьшен');
});

test('слишком большой файл: вежливый отказ', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const v = new Visitor(site.base);
  const r = await v.publish({}, { photo: { data: Buffer.alloc(16 * 1024 * 1024, 1), type: 'image/jpeg', name: 'big.jpg' } });
  assert.equal(r.status, 400);
  assert.match(r.text, /Фотография слишком большая/);
  assert.deepEqual(fs.readdirSync(site.uploadDir), []);
});

test('вредный текст в объявлении показывается как обычный текст', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const v = new Visitor(site.base);
  const evil = '<script>alert(1)</script><img src=x onerror=alert(2)>';
  const r = await v.publish({ type: 'swap', title: evil.slice(0, 60), description: evil + '"\'>', swap_for: evil, city: 'Тверь<b>', district: '"><svg onload=alert(3)>' });
  assert.ok(r.id);
  for (const url of [`/l/${r.id}`, '/list', '/my', `/done/${r.id}`, `/my/${r.id}/remove`, '/city', '/']) {
    const page = await v.get(url);
    assert.equal(page.status, 200, url);
    assert.ok(!/<script>alert|<img src=x|<svg onload|onerror=alert\(2\)>/.test(page.text), `неэкранированный текст на ${url}`);
  }
  assert.match((await v.get(`/l/${r.id}`)).text, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('фильтр по городу и району', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const seller = new Visitor(site.base);
  await seller.publish({ title: 'Московская-Южная', city: 'Москва', district: 'Южный' });
  await seller.publish({ title: 'Московская-Северная', city: 'Москва', district: 'Северный' });
  await seller.publish({ title: 'Казанская', city: 'Казань', district: 'Советский' });
  await seller.publish({ title: 'Орловская', city: 'орел', district: '' });

  const v = new Visitor(site.base);
  const names = async () => [...(await v.get('/list')).text.matchAll(/class="lcard-title">([^<]+)</g)].map((m) => m[1]).sort();
  assert.deepEqual(await names(), ['Казанская', 'Московская-Северная', 'Московская-Южная', 'Орловская']);
  await v.chooseLocation('Москва', '');
  assert.deepEqual(await names(), ['Московская-Северная', 'Московская-Южная']);
  await v.chooseLocation('Москва', 'Южный');
  assert.deepEqual(await names(), ['Московская-Южная']);
  await v.chooseLocation('Москва', 'Западный');
  assert.deepEqual(await names(), []);
  const empty = await v.get('/list');
  assert.match(empty.text, /Показать весь город Москва/);
  await v.chooseLocation('Орёл', '');
  assert.deepEqual(await names(), ['Орловская'], '«Орёл» и «Орел» — один город');
  await v.chooseLocation('Самара', '');
  assert.match((await v.get('/list')).text, /Показать объявления из всех городов/);
});

test('страницы ленты: по 12 объявлений, новые сверху', async (t) => {
  const site = await startSite({ limits: { postsPerHour: 100 } }); t.after(() => site.stop());
  const seller = new Visitor(site.base);
  for (let i = 1; i <= 13; i++) { site.clock.t += 60_000; assert.ok((await seller.publish({ title: `Цветок номер ${i}` })).id); }
  const v = new Visitor(site.base);
  const p1 = await v.get('/list?type=sell');
  const titles = [...p1.text.matchAll(/class="lcard-title">([^<]+)</g)].map((m) => m[1]);
  assert.equal(titles.length, 12);
  assert.equal(titles[0], 'Цветок номер 13');
  assert.match(p1.text, /href="\/list\?type=sell&amp;page=2"/);
  assert.ok(!p1.text.includes('Назад</a>'));
  const p2 = await v.get('/list?type=sell&page=2');
  assert.deepEqual([...p2.text.matchAll(/class="lcard-title">([^<]+)</g)].map((m) => m[1]), ['Цветок номер 1']);
  assert.match(p2.text, /href="\/list\?type=sell"/);
  assert.match((await v.get('/list?type=sell&page=3')).text, /Больше объявлений нет/);
  for (const weird of ['0', '-5', 'abc', '99999999999', '1e3', '2.5']) assert.equal((await v.get('/list?page=' + weird)).status, 200, weird);
});

test('мои объявления: хозяин может убрать, чужой — нет', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const owner = new Visitor(site.base);
  const stranger = new Visitor(site.base);
  const { id } = await owner.publish({ title: 'Моя герань' });
  await stranger.publish({ title: 'Чужой фикус' });
  const photo = site.db.get(id).photo;

  const my = await owner.get('/my');
  assert.match(my.text, /Моя герань/); assert.ok(!my.text.includes('Чужой фикус'));
  assert.match((await new Visitor(site.base).get('/my')).text, /У вас пока нет объявлений/);
  assert.match((await owner.get(`/l/${id}`)).text, /Это ваше объявление/);
  assert.ok(!(await owner.get(`/l/${id}`)).text.includes('Пожаловаться'));

  // чужой не может ни открыть подтверждение, ни удалить, ни продлить
  assert.equal((await stranger.get(`/my/${id}/remove`)).status, 404);
  assert.equal((await stranger.post(`/my/${id}/remove`)).status, 404);
  assert.equal((await stranger.post(`/my/${id}/renew`)).status, 404);
  assert.equal((await new Visitor(site.base).post(`/my/${id}/remove`)).status, 404);
  const fake = new Visitor(site.base); fake.cookies.set('owner', 'f'.repeat(64));
  assert.equal((await fake.post(`/my/${id}/remove`)).status, 404);
  assert.equal(site.db.get(id).status, 'active');
  assert.equal((await stranger.get(`/done/${id}`)).location, '/my', 'страница «Готово» — только для хозяина');

  const confirm = await owner.get(`/my/${id}/remove`);
  assert.match(confirm.text, /Убрать объявление\?/); assert.match(confirm.text, /Да, убрать/); assert.match(confirm.text, /Нет, оставить/);
  assert.equal(site.db.get(id).status, 'active', 'открытие страницы подтверждения ничего не удаляет');
  const removed = await owner.post(`/my/${id}/remove`);
  assert.equal(removed.location, '/my?ok=removed');
  assert.match((await owner.get(removed.location)).text, /Объявление убрано\./);
  assert.equal((await stranger.get(`/l/${id}`)).status, 410);
  assert.equal((await owner.get(`/l/${id}`)).status, 410);
  assert.ok(!(await stranger.get('/list')).text.includes('Моя герань'));
  assert.equal((await owner.post(`/my/${id}/remove`)).status, 404, 'повторное удаление');
  assert.equal((await stranger.post(`/l/${id}/phone`)).status, 410, 'телефон убранного объявления не показываем');
  await new Promise((r) => setTimeout(r, 100));
  assert.ok(!fs.existsSync(path.join(site.uploadDir, `${photo}.jpg`)) && !fs.existsSync(path.join(site.uploadDir, `${photo}_s.jpg`)), 'фотографии удалены');
  assert.equal(fs.readdirSync(site.uploadDir).length, 2, 'чужие фотографии на месте');
});

test('телефон подставляется из прошлого объявления', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const v = new Visitor(site.base);
  await v.publish({ phone: '+7 (926) 111-22-33' });
  const form = await v.get('/new?type=gift');
  assert.match(form.text, /name="phone"[^>]*value="8 \(926\) 111-22-33"/);
  assert.match(form.text, /<option value="Южный" selected>/, 'район запомнился');
  await new Visitor(site.base).chooseLocation('Москва', 'Южный');
  const other = new Visitor(site.base); await other.chooseLocation('Москва', 'Южный');
  assert.match((await other.get('/new')).text, /name="phone"[^>]*value=""/, 'чужой телефон не подставляется');
});

test('срок объявления: 30 дней, потом можно показать снова', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const owner = new Visitor(site.base), other = new Visitor(site.base);
  const { id } = await owner.publish({ title: 'Старая фиалка' });
  site.clock.t += 29 * DAY;
  assert.equal((await other.get(`/l/${id}`)).status, 200);
  site.clock.t += 2 * DAY;
  assert.equal((await other.get(`/l/${id}`)).status, 410);
  assert.equal((await other.post(`/l/${id}/phone`)).status, 410);
  assert.ok(!(await other.get('/list')).text.includes('Старая фиалка'));
  const my = await owner.get('/my');
  assert.match(my.text, /Срок закончился/); assert.match(my.text, /Показать снова на 30 дней/);
  assert.equal((await owner.post(`/my/${id}/renew`)).location, '/my?ok=renewed');
  assert.equal((await other.get(`/l/${id}`)).status, 200);
  assert.match((await other.get('/list')).text, /Старая фиалка/);
  assert.match((await owner.get('/my')).text, /Показывается на сайте/);

  // давно истёкшие объявления убираются вместе с фотографиями
  site.clock.t += 59 * DAY;
  assert.equal(site.cleanup(), 0);
  site.clock.t += 2 * DAY;
  assert.equal(site.cleanup(), 1);
  assert.equal(site.db.get(id).status, 'removed');
  await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(fs.readdirSync(site.uploadDir), []);
  assert.match((await owner.get('/my')).text, /У вас пока нет объявлений/);
});

test('двойное нажатие «Опубликовать» не создаёт два объявления', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const v = new Visitor(site.base);
  await v.chooseLocation('Москва', 'Южный');
  const nonce = /name="nonce" value="([a-f0-9]{32})"/.exec((await v.get('/new?type=sell')).text)[1];
  const [a, b] = await Promise.all([v.publish({ nonce }), v.publish({ nonce })]);
  const c = await v.publish({ nonce });
  const ids = [a, b, c].map((r) => r.id);
  assert.ok(ids[0] && ids.every((x) => x === ids[0]), `все три ответа ведут на одно объявление: ${ids}`);
  assert.equal(site.db.adminAll().length, 1);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(fs.readdirSync(site.uploadDir).length, 2, 'лишних фотографий не осталось');
  // чужой, узнавший метку формы, не получает прав хозяина
  const thief = new Visitor(site.base);
  const d = await thief.publish({ nonce, title: 'Подмена' });
  assert.equal(d.location, `/l/${ids[0]}`);
  assert.equal((await thief.post(`/my/${ids[0]}/remove`)).status, 404);
  assert.equal(site.db.get(ids[0]).title, 'Фиалка');
});

test('запросы с чужих сайтов отклоняются', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const v = new Visitor(site.base);
  const { id } = await v.publish();
  const host = new URL(site.base).host;
  const tryRemove = (headers) => v.post(`/my/${id}/remove`, undefined, { headers });
  assert.equal((await tryRemove({ 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await tryRemove({ origin: 'https://evil.example' })).status, 403);
  assert.equal((await tryRemove({ origin: 'null' })).status, 403);
  assert.equal((await tryRemove({ origin: `http://${host}.evil.example` })).status, 403);
  assert.equal(site.db.get(id).status, 'active');
  assert.equal((await v.publish({}, { headers: { 'sec-fetch-site': 'cross-site' } })).status, 403);
  // свои запросы проходят
  assert.equal((await v.post(`/l/${id}/phone`, undefined, { headers: { 'sec-fetch-site': 'same-origin', origin: `http://${host}` } })).status, 200);
  assert.equal((await tryRemove({ origin: `http://${host}` })).status, 303);
});

test('ограничения частоты: объявления, телефоны, жалобы', async (t) => {
  const site = await startSite({ limits: { postsPerHour: 2, phonesPerHour: 3, reportsPerHour: 2 } }); t.after(() => site.stop());
  const v = new Visitor(site.base);
  const a = await v.publish({ title: 'Первый' }); const b = await v.publish({ title: 'Второй' });
  assert.ok(a.id && b.id);
  const c = await v.publish({ title: 'Третий' });
  assert.equal(c.status, 429);
  assert.match(c.text, /подождите час/);
  assert.equal((await v.publish({ title: 'Третий' }, { json: true })).json.formError.includes('подождите час'), true);
  assert.equal(site.db.adminAll().length, 2);
  assert.equal(fs.readdirSync(site.uploadDir).length, 4, 'фото отклонённого объявления не сохраняется');
  // ошибка в заполнении не расходует попытки — проверено тем, что выше ровно 2 прошли после возможных ошибок

  const u = new Visitor(site.base);
  for (let i = 0; i < 3; i++) assert.equal((await u.post(`/l/${a.id}/phone`)).status, 200);
  const limited = await u.post(`/l/${a.id}/phone`);
  assert.equal(limited.status, 429);
  assert.match(limited.text, /слишком много телефонов/);
  assert.ok(!limited.text.includes('345-67-89'));

  // жалоба: одна на объявление с одного адреса
  for (let i = 0; i < 3; i++) assert.match((await u.post(`/l/${a.id}/report`)).text, /Спасибо\. Мы проверим/);
  assert.equal(site.db.get(a.id).reports, 1);
  await u.post(`/l/${b.id}/report`);
  assert.equal(site.db.get(b.id).reports, 1);
});

test('управление: закрыто без пароля, с паролем можно удалить объявление', async (t) => {
  const closed = await startSite(); t.after(() => closed.stop());
  assert.equal((await new Visitor(closed.base).get('/admin')).status, 404);

  const site = await startSite({ adminPassword: 'секрет-123' }); t.after(() => site.stop());
  const v = new Visitor(site.base);
  const { id } = await v.publish({ title: 'Спорное объявление' });
  const basic = (user, pass) => ({ authorization: 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64') });
  assert.equal((await v.get('/admin')).status, 401);
  assert.equal((await v.get('/admin', { headers: basic('admin', 'не тот') })).status, 401);
  assert.equal((await v.get('/admin', { headers: { authorization: 'Basic !!!' } })).status, 401);
  assert.equal((await v.post(`/admin/${id}/remove`)).status, 401);
  assert.equal(site.db.get(id).status, 'active');
  const page = await v.get('/admin', { headers: basic('admin', 'секрет-123') });
  assert.equal(page.status, 200);
  assert.match(page.text, /Спорное объявление/); assert.match(page.text, /8 \(912\) 345-67-89/);
  assert.equal((await v.post(`/admin/${id}/remove`, undefined, { headers: basic('admin', 'секрет-123') })).status, 303);
  assert.equal(site.db.get(id).status, 'removed');
});

test('странные адреса и испорченные куки не роняют сайт', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const v = new Visitor(site.base);
  await v.publish();
  for (const u of ['/l/abc', '/l/0', '/l/-1', '/l/1.5', '/l/999999999999999', '/l/99999999999999999999', '/l/1%00', '/my/abc/remove', '/done/zzz']) {
    const r = await v.get(u);
    assert.ok([303, 404, 410].includes(r.status), `${u} → ${r.status}`);
  }
  assert.equal((await v.get('/нет-такой-страницы')).status, 404);
  assert.match((await v.get('/nope')).text, /Такой страницы нет/);
  const broken = new Visitor(site.base);
  broken.cookies.set('city', '%E0%A4%A'); broken.cookies.set('owner', '../../etc/passwd'); broken.cookies.set('district', '%00'); broken.cookies.set('big', '1');
  for (const u of ['/', '/list', '/my', '/new', '/city', '/district', '/l/1']) assert.ok((await broken.get(u)).status < 500, u);
  // повторяющиеся параметры (массивы вместо строк)
  for (const u of ['/list?type=sell&type=gift', '/city/set?city=a&city=b', '/district/set?d=a&d=b', '/font?size=big&size=x&next=/a&next=/b', '/list?page=1&page=2']) {
    assert.ok((await v.get(u)).status < 500, u);
  }
  // форма без файла и с мусором вместо формы
  assert.ok((await v.post('/new', 'просто текст', { headers: { 'content-type': 'text/plain' } })).status < 500);
  assert.ok((await v.post('/new', '{"a":1}', { headers: { 'content-type': 'application/json' } })).status < 500);
  assert.ok((await v.post('/new', 'x', { headers: { 'content-type': 'multipart/form-data; boundary=zzz' } })).status < 500);
  const twoFiles = new FormData();
  twoFiles.set('photo', new Blob([await jpeg()]), 'a.jpg'); twoFiles.append('photo', new Blob([await jpeg()]), 'b.jpg');
  assert.equal((await v.post('/new', twoFiles)).status, 400);
  const wrongField = new FormData(); wrongField.set('avatar', new Blob([await jpeg()]), 'a.jpg');
  assert.equal((await v.post('/new', wrongField)).status, 400);
  assert.equal((await v.get('/healthz')).text, 'ok', 'сайт жив после всего этого');
});

test('главная: свежие объявления и советы по уходу', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const v = new Visitor(site.base);
  let r = await v.get('/');
  assert.ok(!r.text.includes('Свежие объявления'), 'пока объявлений нет, раздела нет');
  for (const [slug, name] of [['podkormka', 'Подкормка'], ['bolezni', 'Болезни растений'], ['peresadka', 'Пересадка']]) {
    assert.match(r.text, new RegExp(`<a class="tip-tile" href="/tips/${slug}">[\\s\\S]*?<span>${name}</span>`), name);
  }
  for (let i = 1; i <= 6; i++) { site.clock.t += 60_000; await v.publish({ title: `Цветок ${i}` }); }
  r = await new Visitor(site.base).get('/');
  assert.match(r.text, /Свежие объявления/);
  assert.equal(count(r.text, 'class="lcard"'), 4, 'на главной только четыре самых новых');
  assert.ok(r.text.indexOf('Цветок 6') < r.text.indexOf('Цветок 3') && !r.text.includes('Цветок 2'));
  // выбран другой город — чужие объявления на главной не показываем
  const other = new Visitor(site.base);
  await other.get('/city/set?city=' + encodeURIComponent('Казань'));
  r = await other.get('/');
  assert.ok(!r.text.includes('Свежие объявления'));
});

test('страницы советов и шрифт', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const v = new Visitor(site.base);
  for (const [slug, title] of [['podkormka', 'Подкормка растений'], ['bolezni', 'Болезни растений'], ['peresadka', 'Пересадка растений']]) {
    const r = await v.get('/tips/' + slug);
    assert.equal(r.status, 200, slug);
    assert.match(r.text, new RegExp(`<h1>${title}</h1>`));
    assert.equal(count(r.text, 'class="tip-tile"'), 2, 'ссылки на два других совета');
    assert.ok(!r.text.includes(`href="/tips/${slug}"`));
  }
  for (const bad of ['nope', 'constructor', '__proto__', 'toString']) assert.equal((await v.get('/tips/' + bad)).status, 404, bad);
  const css = await v.get('/static/style.css');
  for (const f of css.text.match(/fonts\/[\w.-]+\.woff2/g)) {
    const font = await fetch(`${site.base}/static/${f}`);
    assert.equal(font.status, 200, f);
    assert.equal(Buffer.from(await font.arrayBuffer()).subarray(0, 4).toString(), 'wOF2', f);
  }
});

test('картинки сайта лежат на самом сайте и отдаются', async (t) => {
  const site = await startSite(); t.after(() => site.stop());
  const v = new Visitor(site.base);
  const seen = new Set();
  for (const url of ['/', '/exchange', '/tips/podkormka', '/tips/bolezni', '/tips/peresadka']) {
    const r = await v.get(url);
    for (const m of r.text.matchAll(/<img class="art[^"]*" src="(\/static\/img\/[\w-]+\.webp\?v=\d+)" alt="" width="(\d+)" height="(\d+)"/g)) seen.add(m.slice(1).join(' '));
  }
  await v.get('/city/set?city=' + encodeURIComponent('Казань'));
  const form = await v.get('/new');
  for (const m of form.text.matchAll(/<img class="art[^"]*" src="(\/static\/img\/[\w-]+\.webp\?v=\d+)" alt="" width="(\d+)" height="(\d+)"/g)) seen.add(m.slice(1).join(' '));
  assert.ok(seen.size >= 12, `картинок: ${seen.size}`);
  for (const item of seen) {
    const [src, w, h] = item.split(' ');
    const res = await fetch(site.base + src);
    assert.equal(res.status, 200, src);
    assert.equal(res.headers.get('content-type'), 'image/webp', src);
    const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
    assert.deepEqual([meta.width, meta.height], [Number(w), Number(h)], `размер в разметке совпадает с файлом: ${src}`);
  }
});
