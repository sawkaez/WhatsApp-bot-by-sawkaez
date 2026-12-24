// Проверка сайта в настоящем браузере (Chromium через Playwright), как будто с телефона.
// Запуск: npm run test:e2e. Если Playwright не установлен, тесты пропускаются.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { startSite, jpeg } from './helpers.js';

const require = createRequire(import.meta.url);
let chromium = null;
try { ({ chromium } = require('playwright')); } catch { /* нет Playwright — пропускаем */ }
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const SHOTS = process.env.SHOTS_DIR || '';
// Обычные проверки идут с выключенным движением (так страница сразу в конечном виде); само движение проверяет отдельный тест внизу.
const PHONE = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'ru-RU', reducedMotion: 'reduce' };

async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

/** Проверка доступности: контраст, подписи полей, размеры и т. п. */
async function checkA11y(page, label) {
  await page.evaluate(axeSource);
  const result = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'] }));
  const problems = result.violations.map((v) => `${v.id}: ${v.help} → ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
  assert.deepEqual(problems, [], `доступность (${label})`);
}

/** Нет горизонтальной прокрутки и мелких кнопок. */
async function checkLayout(page, label) {
  const info = await page.evaluate(() => {
    const small = [];
    for (const el of document.querySelectorAll('a.btn, button.btn, a.tile, a.tab, a.lcard, .fontbtn, label.btn, .linkbtn, select, input[type=text], input[type=tel], textarea')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.height < 44 || r.width < 44) small.push(`${el.textContent.trim().slice(0, 30) || el.id} ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    const fs = parseFloat(getComputedStyle(document.body).fontSize);
    return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, small, fs };
  });
  assert.ok(info.overflow <= 0, `горизонтальная прокрутка на «${label}»: ${info.overflow}px`);
  assert.deepEqual(info.small, [], `слишком мелкие кнопки на «${label}»`);
  assert.ok(info.fs >= 20, `основной шрифт не меньше 20px («${label}»): ${info.fs}`);
}

async function setup(t, contextOptions = {}, siteOptions = {}) {
  const site = await startSite(siteOptions);
  const browser = await chromium.launch();
  const context = await browser.newContext({ ...PHONE, baseURL: site.base, ...contextOptions });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`${r.status()} ${r.url()}`); });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cvety-e2e-'));
  const photoPath = path.join(tmp, 'fialka.jpg');
  fs.writeFileSync(photoPath, await jpeg({ width: 3000, height: 2000, color: '#7b4fa3' }));
  t.after(async () => { await browser.close(); await site.stop(); fs.rmSync(tmp, { recursive: true, force: true }); });
  return { site, browser, context, page, errors, photoPath, tmp };
}

const skip = chromium ? false : 'Playwright не установлен';

/** Пока страница ждёт следующую, заглянуть в неё снаружи нельзя — поэтому она сама записывает, что показала. */
async function watchLoader(page) {
  await page.evaluate(() => {
    let t0 = performance.now();
    document.addEventListener('click', () => { t0 = performance.now(); }, true); // время считаем от нажатия
    const seen = {};
    const look = () => {
      for (const [key, sel] of [['bar', '.navbar.on'], ['veil', '.veil.on'], ['going', '.is-going'], ['spinner', '.is-busy .spinner']]) {
        const el = document.querySelector(sel);
        if (!el) continue;
        if (!(key in seen)) seen[key] = { at: Math.round(performance.now() - t0), text: el.textContent.trim(), shown: false };
        const cs = getComputedStyle(el); // завеса проявляется плавно, поэтому смотрим и позже
        if (cs.visibility === 'visible' && Number(cs.opacity) > 0.5) seen[key].shown = true;
      }
      sessionStorage.setItem('loader-seen', JSON.stringify(seen));
    };
    new MutationObserver(look).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    setInterval(look, 50);
  });
}
const loaderSeen = (page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('loader-seen') || '{}'));

test('продажа с телефона: от главной до звонка покупателя', { skip }, async (t) => {
  const { site, browser, page, errors, photoPath } = await setup(t);

  await page.goto('/');
  await checkLayout(page, 'главная'); await checkA11y(page, 'главная'); await shot(page, '01-home');
  const tiles = await page.locator('.tile-name').allTextContents();
  assert.deepEqual(tiles, ['Купить цветы', 'Продать цветы', 'Обменяться цветами', 'Отдать бесплатно']);

  // Продать → сначала город и район
  await page.getByRole('link', { name: /Продать цветы/ }).click();
  await page.waitForURL(/\/city\?/);
  await checkLayout(page, 'город'); await checkA11y(page, 'город'); await shot(page, '02-city');
  await page.getByRole('link', { name: 'Москва', exact: true }).click();
  await page.waitForURL(/\/district\?/);
  await checkLayout(page, 'район'); await checkA11y(page, 'район'); await shot(page, '03-district');
  await page.getByRole('link', { name: 'Южный', exact: true }).click();
  await page.waitForURL(/\/new\?type=sell/);

  // Шаг 1: фото
  assert.equal(await page.locator('#progress').textContent(), 'Шаг 1 из 5');
  assert.equal(await page.locator('.step:visible').count(), 1, 'виден только один шаг');
  await checkLayout(page, 'шаг фото'); await checkA11y(page, 'шаг фото'); await shot(page, '04-step-photo');
  await page.getByRole('button', { name: /Дальше/ }).click();
  assert.match(await page.locator('#step-error').textContent(), /Добавьте фотографию растения/);
  assert.equal(await page.locator('#progress').textContent(), 'Шаг 1 из 5', 'без фото дальше не пускаем');
  await page.setInputFiles('#photo-cam', photoPath);
  await page.locator('#preview').waitFor({ state: 'visible' });
  assert.match(await page.locator('#photo-status').textContent(), /Фотография готова/);
  await shot(page, '05-step-photo-ready');
  await page.getByRole('button', { name: /Дальше/ }).click();

  // Шаг 2: название
  assert.equal(await page.locator('#progress').textContent(), 'Шаг 2 из 5');
  await page.getByRole('button', { name: /Дальше/ }).click();
  assert.match(await page.locator('#step-error').textContent(), /Напишите название растения/);
  await page.fill('#title', 'Фиалка узамбарская');
  await page.fill('#description', 'Цветёт розовыми цветами.');
  await checkLayout(page, 'шаг название'); await checkA11y(page, 'шаг название'); await shot(page, '06-step-title');
  await page.press('#title', 'Enter'); // Enter = «Дальше»

  // Шаг 3: цена (шаг «что сделать» пропущен — уже выбрано «Продать»)
  assert.equal(await page.locator('#progress').textContent(), 'Шаг 3 из 5');
  assert.ok(await page.locator('#price').isVisible());
  await page.fill('#price', 'сто');
  await page.getByRole('button', { name: /Дальше/ }).click();
  assert.match(await page.locator('#step-error').textContent(), /Напишите цену цифрами/);
  await page.fill('#price', '150');
  await checkA11y(page, 'шаг цена'); await shot(page, '07-step-price');
  await page.getByRole('button', { name: /Дальше/ }).click();

  // Шаг 4: район и телефон
  assert.equal(await page.locator('#progress').textContent(), 'Шаг 4 из 5');
  assert.equal(await page.locator('#district').inputValue(), 'Южный', 'район уже подставлен');
  await page.fill('#phone', '8 912 345');
  await page.getByRole('button', { name: /Дальше/ }).click();
  assert.match(await page.locator('#step-error').textContent(), /Напишите номер телефона полностью/);
  await page.fill('#phone', '8 912 345-67-89');
  await checkLayout(page, 'шаг телефон'); await checkA11y(page, 'шаг телефон'); await shot(page, '08-step-contact');
  await page.getByRole('button', { name: /Дальше/ }).click();

  // Шаг 5: проверка, «Назад» ничего не теряет
  assert.equal(await page.locator('#progress').textContent(), 'Шаг 5 из 5');
  const review = await page.locator('#review').innerText();
  for (const s of ['Фиалка узамбарская', '150', 'Москва, Южный', '8 912 345-67-89']) assert.ok(review.includes(s), `в проверке есть «${s}»`);
  await page.getByRole('button', { name: /Назад/ }).click();
  assert.equal(await page.locator('#phone').inputValue(), '8 912 345-67-89');
  await page.getByRole('button', { name: /Дальше/ }).click();
  await checkLayout(page, 'шаг проверка'); await checkA11y(page, 'шаг проверка'); await shot(page, '09-step-review');
  await page.getByRole('button', { name: /Опубликовать/ }).click();

  await page.waitForURL(/\/done\/\d+/);
  assert.match(await page.locator('h1').textContent(), /Объявление опубликовано!/);
  await checkLayout(page, 'готово'); await checkA11y(page, 'готово'); await shot(page, '10-done');

  // на сервер ушла уменьшенная фотография, а не исходные 3000×2000
  const rows = site.db.adminAll();
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].title, rows[0].price, rows[0].type, rows[0].district, rows[0].phone], ['Фиалка узамбарская', 150, 'sell', 'Южный', '+79123456789']);
  const sharp = (await import('sharp')).default;
  const meta = await sharp(path.join(site.uploadDir, `${rows[0].photo}.jpg`)).metadata();
  assert.deepEqual([meta.width, meta.height], [1600, 1067]);

  // Мои объявления
  await page.getByRole('link', { name: 'На главную' }).last().click();
  await page.getByRole('link', { name: /Мои объявления/ }).first().click();
  assert.match(await page.locator('.my-title').textContent(), /Фиалка узамбарская/);
  await checkLayout(page, 'мои'); await checkA11y(page, 'мои'); await shot(page, '11-my');

  // Покупатель — другой человек с другого телефона
  const buyerCtx = await browser.newContext({ ...PHONE, baseURL: site.base });
  const buyer = await buyerCtx.newPage();
  buyer.on('pageerror', (e) => errors.push(String(e)));
  await buyer.goto('/');
  await buyer.getByRole('link', { name: /Купить цветы/ }).click();
  await buyer.waitForURL(/\/list\?type=sell/);
  await checkLayout(buyer, 'лента'); await checkA11y(buyer, 'лента'); await shot(buyer, '12-list');
  await buyer.getByRole('link', { name: /Фиалка узамбарская/ }).click();
  await buyer.waitForURL(/\/l\/\d+/);
  assert.ok(!(await buyer.content()).includes('345-67-89'));
  await checkLayout(buyer, 'объявление'); await checkA11y(buyer, 'объявление'); await shot(buyer, '13-listing');
  await buyer.getByRole('button', { name: /Показать телефон/ }).click();
  await buyer.getByText('8 (912) 345-67-89').waitFor();
  assert.equal(await buyer.getByRole('link', { name: /Позвонить/ }).getAttribute('href'), 'tel:+79123456789');
  await checkLayout(buyer, 'телефон'); await checkA11y(buyer, 'телефон'); await shot(buyer, '14-phone');
  const natural = await buyer.locator('.photo img').evaluate((img) => img.complete && img.naturalWidth);
  assert.equal(natural, 1600, 'фотография загрузилась');

  // Хозяин убирает объявление
  await page.getByRole('link', { name: 'Убрать объявление' }).click();
  await checkA11y(page, 'подтверждение'); await shot(page, '15-remove-confirm');
  await page.getByRole('button', { name: 'Да, убрать' }).click();
  await page.waitForURL(/\/my\?ok=removed/);
  assert.match(await page.locator('[role=status]').textContent(), /Объявление убрано/);
  await buyer.reload();
  assert.match(await buyer.locator('h1').textContent(), /Этого объявления уже нет/);

  assert.deepEqual(errors.filter((e) => !/410|404/.test(e)), [], 'ошибок в браузере нет');
});

test('обмен и подарок: шаги формы подстраиваются', { skip }, async (t) => {
  const { site, page, errors, photoPath } = await setup(t);
  await page.goto('/city/set?city=' + encodeURIComponent('Казань') + '&next=/');
  await page.getByRole('link', { name: 'Советский', exact: true }).click();
  await page.waitForURL((u) => u.pathname === '/');

  // Обмен: промежуточная страница с двумя кнопками
  await page.getByRole('link', { name: /Обменяться цветами/ }).click();
  await checkLayout(page, 'обмен'); await checkA11y(page, 'обмен'); await shot(page, '20-exchange');
  await page.getByRole('link', { name: /Предложить своё растение/ }).click();
  await page.waitForURL(/\/new\?type=swap/);
  assert.equal(await page.locator('#progress').textContent(), 'Шаг 1 из 5');
  await page.setInputFiles('#photo', photoPath);
  await page.locator('#preview').waitFor({ state: 'visible' });
  await page.getByRole('button', { name: /Дальше/ }).click();
  await page.fill('#title', 'Герань');
  await page.getByRole('button', { name: /Дальше/ }).click();
  assert.ok(await page.locator('#swap_for').isVisible(), 'вместо цены — условия обмена');
  assert.ok(!(await page.locator('#price').isVisible()));
  await page.getByRole('button', { name: /Дальше/ }).click(); // условия можно не заполнять
  await page.fill('#phone', '89261112233');
  await page.getByRole('button', { name: /Дальше/ }).click();
  assert.match(await page.locator('#review').innerText(), /Обмен: по договорённости/);
  await page.getByRole('button', { name: /Опубликовать/ }).click();
  await page.waitForURL(/\/done\/\d+/);

  // Подарок: шага с ценой нет вовсе, телефон уже подставлен
  await page.goto('/');
  await page.getByRole('link', { name: /Отдать бесплатно/ }).click();
  await page.waitForURL(/\/new\?type=gift/);
  assert.equal(await page.locator('#progress').textContent(), 'Шаг 1 из 4');
  await page.setInputFiles('#photo', photoPath);
  await page.locator('#preview').waitFor({ state: 'visible' });
  await page.getByRole('button', { name: /Дальше/ }).click();
  await page.fill('#title', 'Кактус');
  await page.getByRole('button', { name: /Дальше/ }).click();
  assert.equal(await page.locator('#progress').textContent(), 'Шаг 3 из 4');
  assert.equal(await page.locator('#phone').inputValue(), '8 (926) 111-22-33');
  await page.getByRole('button', { name: /Дальше/ }).click();
  assert.match(await page.locator('#review').innerText(), /Цена: бесплатно/);
  await page.getByRole('button', { name: /Опубликовать/ }).click();
  await page.waitForURL(/\/done\/\d+/);

  // Форма без заранее выбранного действия: есть шаг «Что вы хотите сделать?»
  await page.getByRole('link', { name: 'Разместить ещё одно' }).click();
  await page.waitForURL((u) => u.pathname === '/new');
  assert.equal(await page.locator('#progress').textContent(), 'Шаг 1 из 5');
  await page.setInputFiles('#photo', photoPath);
  await page.locator('#preview').waitFor({ state: 'visible' });
  await page.getByRole('button', { name: /Дальше/ }).click();
  await page.fill('#title', 'Фикус');
  await page.getByRole('button', { name: /Дальше/ }).click();
  await page.getByRole('button', { name: /Дальше/ }).click();
  assert.match(await page.locator('#step-error').textContent(), /Выберите, что вы хотите сделать/);
  await checkLayout(page, 'шаг выбор'); await checkA11y(page, 'шаг выбор'); await shot(page, '21-step-type');
  await page.locator('.radio', { hasText: 'Продать' }).click();
  assert.equal(await page.locator('#progress').textContent(), 'Шаг 3 из 6');
  await page.getByRole('button', { name: /Дальше/ }).click();
  await page.fill('#price', '0');
  await page.getByRole('button', { name: /Дальше/ }).click();
  assert.match(await page.locator('#step-error').textContent(), /Цена не может быть ноль/);
  // передумал: назад и «Подарить» — шаг с ценой исчезает
  await page.getByRole('button', { name: /Назад/ }).click();
  await page.locator('.radio', { hasText: 'Подарить' }).click();
  assert.equal(await page.locator('#progress').textContent(), 'Шаг 3 из 5');
  await page.getByRole('button', { name: /Дальше/ }).click();
  assert.ok(await page.locator('#phone').isVisible());
  await page.getByRole('button', { name: /Дальше/ }).click();
  await page.getByRole('button', { name: /Опубликовать/ }).click();
  await page.waitForURL(/\/done\/\d+/);

  const rows = site.db.adminAll().map((r) => [r.title, r.type, r.price, r.city, r.district]).sort();
  assert.deepEqual(rows, [['Герань', 'swap', null, 'Казань', 'Советский'], ['Кактус', 'gift', null, 'Казань', 'Советский'], ['Фикус', 'gift', null, 'Казань', 'Советский']]);

  // раздел «Взять цветы бесплатно» и вкладки
  await page.goto('/');
  await page.getByRole('link', { name: /Взять цветы бесплатно/ }).click();
  assert.deepEqual((await page.locator('.lcard-title').allTextContents()).sort(), ['Кактус', 'Фикус']);
  await page.getByRole('link', { name: 'Меняют', exact: true }).click();
  assert.deepEqual(await page.locator('.lcard-title').allTextContents(), ['Герань']);
  await shot(page, '22-list-swap');
  assert.deepEqual(errors, []);
});

test('ошибка сервера и обрыв связи: форма не теряется, дубль не создаётся', { skip }, async (t) => {
  const { site, page, context, photoPath } = await setup(t);
  await page.goto('/city/set?city=' + encodeURIComponent('Тверь') + '&next=' + encodeURIComponent('/new?type=sell'));
  await page.fill('#custom-district', 'заволжский');
  await page.getByRole('button', { name: 'Готово' }).click();
  await page.waitForURL(/\/new\?type=sell/);
  await page.setInputFiles('#photo', photoPath);
  await page.locator('#preview').waitFor({ state: 'visible' });
  await page.getByRole('button', { name: /Дальше/ }).click();
  await page.fill('#title', 'Роза');
  await page.getByRole('button', { name: /Дальше/ }).click();
  await page.fill('#price', '300 руб');
  await page.getByRole('button', { name: /Дальше/ }).click();
  assert.equal(await page.locator('#district').inputValue(), 'Заволжский');
  await page.fill('#phone', '+7 912 000-11-22');
  await page.getByRole('button', { name: /Дальше/ }).click();

  // связь пропала
  await context.setOffline(true);
  await page.getByRole('button', { name: /Опубликовать/ }).click();
  await page.locator('#step-error').waitFor({ state: 'visible' });
  assert.match(await page.locator('#step-error').textContent(), /Нет связи с интернетом/);
  assert.ok(await page.getByRole('button', { name: /Опубликовать/ }).isEnabled(), 'кнопку можно нажать ещё раз');
  await context.setOffline(false);

  // сервер принял объявление, но ответ до телефона не дошёл → человек жмёт ещё раз
  let dropped = false;
  await page.route('**/new', async (route) => {
    if (!dropped && route.request().method() === 'POST') { dropped = true; await route.fetch(); await route.abort(); }
    else await route.fallback();
  });
  await page.getByRole('button', { name: /Опубликовать/ }).click();
  await page.locator('#step-error').waitFor({ state: 'visible' });
  assert.equal(site.db.adminAll().length, 1, 'первый запрос дошёл до сервера');
  await page.getByRole('button', { name: /Опубликовать/ }).click();
  await page.waitForURL(/\/done\/\d+/);
  assert.equal(site.db.adminAll().length, 1, 'повторное нажатие не создало второе объявление');
  const row = site.db.adminAll()[0];
  assert.deepEqual([row.title, row.price, row.city, row.district, row.phone], ['Роза', 300, 'Тверь', 'Заволжский', '+79120001122']);
  await page.goto('/my');
  assert.match(await page.locator('.my-title').textContent(), /Роза/, 'объявление числится за хозяином');
});

test('без JavaScript (старый телефон): всё работает обычной формой', { skip }, async (t) => {
  const { site, page, errors, photoPath } = await setup(t, { javaScriptEnabled: false });
  await page.goto('/');
  await page.getByRole('link', { name: /Продать цветы/ }).click();
  await page.getByRole('link', { name: 'Новосибирск', exact: true }).click();
  await page.getByRole('link', { name: 'Ленинский', exact: true }).click();
  await page.waitForURL(/\/new\?type=sell/);
  assert.equal(await page.locator('.step:visible').count(), 7, 'без скрипта видны все поля сразу');
  assert.ok(!(await page.locator('#next').isVisible()));
  await shot(page, '30-nojs-form');

  // первая попытка с ошибкой
  await page.setInputFiles('#photo', photoPath);
  await page.fill('#title', 'Алоэ');
  await page.fill('#price', '200');
  await page.fill('#phone', '12345');
  await page.getByRole('button', { name: /Опубликовать/ }).click();
  assert.match(await page.locator('.alert').first().innerText(), /Напишите номер телефона полностью/);
  assert.equal(await page.locator('#title').inputValue(), 'Алоэ', 'введённое сохранилось');
  assert.equal(await page.locator('#price').inputValue(), '200');
  assert.equal(await page.locator('#district').inputValue(), 'Ленинский');
  await shot(page, '31-nojs-error');

  await page.setInputFiles('#photo', photoPath);
  await page.fill('#phone', '8 913 222-33-44');
  await page.getByRole('button', { name: /Опубликовать/ }).click();
  await page.waitForURL(/\/done\/\d+/);
  const row = site.db.adminAll()[0];
  assert.deepEqual([row.title, row.type, row.price, row.city, row.district, row.phone], ['Алоэ', 'sell', 200, 'Новосибирск', 'Ленинский', '+79132223344']);

  await page.getByRole('link', { name: 'Посмотреть моё объявление' }).click();
  assert.match(await page.locator('h1').textContent(), /Алоэ/);
  await page.getByRole('link', { name: 'Убрать объявление' }).click();
  await page.getByRole('link', { name: 'Нет, оставить' }).click();
  assert.match(await page.locator('.my-title').textContent(), /Алоэ/);
  assert.deepEqual(errors.filter((e) => !/status of 400/.test(e)), [], 'кроме ожидаемого отказа из-за телефона, ошибок нет');
});

test('крупный шрифт, узкий экран и компьютер: ничего не ломается', { skip }, async (t) => {
  const { site, browser, page, photoPath } = await setup(t, { viewport: { width: 320, height: 640 } });
  // наполним ленту, в том числе очень длинными словами
  const { Visitor } = await import('./helpers.js');
  const v = new Visitor(site.base);
  await v.publish({ title: 'Оченьдлинноеназваниебезпробеловкотороенедолжноломатьстраницу', description: 'ы'.repeat(200) + ' ' + 'https://example.com/' + 'a'.repeat(150), price: '1000000' });
  await v.publish({ type: 'swap', title: 'Герань душистая', swap_for: 'Наоченьдлинноесловобезпробеловкотороенедолжноломатьстраницусовсем' });
  await v.publish({ type: 'gift', title: 'Рассада помидоров «Бычье сердце», 10 штук в стаканчиках', city: 'Комсомольск-на-Амуре', district: 'Центральный округ у вокзала' });

  await page.goto('/');
  await page.getByRole('link', { name: /Текст крупнее/ }).click();
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).fontSize), '24px');
  for (const [url, name] of [['/', 'главная'], ['/list', 'лента'], ['/l/1', 'объявление 1'], ['/l/2', 'объявление 2'], ['/l/3', 'объявление 3'], ['/city', 'город'], ['/help', 'помощь'], ['/exchange', 'обмен'], ['/my', 'мои (пусто)'], ['/nope', '404']]) {
    await page.goto(url);
    await checkLayout(page, `${name}, 320px, крупно`);
    await checkA11y(page, `${name}, 320px, крупно`);
    await shot(page, `40-big-320-${name.replace(/[^a-zа-я0-9]+/gi, '-')}`);
  }
  // форма в крупном шрифте на узком экране
  await page.goto('/city/set?city=' + encodeURIComponent('Санкт-Петербург') + '&next=/new');
  await page.getByRole('link', { name: 'Петродворцовый', exact: true }).click();
  await page.waitForURL((u) => u.pathname === '/new');
  for (const stepName of ['photo', 'title', 'type']) {
    await checkLayout(page, `форма ${stepName}, 320px, крупно`);
    if (stepName === 'photo') { await page.setInputFiles('#photo', photoPath); await page.locator('#preview').waitFor({ state: 'visible' }); }
    if (stepName === 'title') await page.fill('#title', 'Фиалка');
    if (stepName === 'type') { await page.locator('.radio', { hasText: 'Продать' }).click(); await shot(page, '41-big-320-type'); }
    await page.getByRole('button', { name: /Дальше/ }).click();
  }
  await checkLayout(page, 'форма price, 320px, крупно');
  await shot(page, '42-big-320-price');

  // компьютер
  const desk = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, baseURL: site.base, locale: 'ru-RU', reducedMotion: 'reduce' })).newPage();
  for (const [url, name] of [['/', 'главная'], ['/list', 'лента'], ['/l/1', 'объявление'], ['/help', 'помощь']]) {
    await desk.goto(url);
    await checkLayout(desk, `${name}, компьютер`);
    await checkA11y(desk, `${name}, компьютер`);
    await shot(desk, `50-desktop-${name}`);
  }
});

test('управление с клавиатуры: форму можно пройти без мыши', { skip }, async (t) => {
  const { site, page, photoPath } = await setup(t, { viewport: { width: 1024, height: 768 }, isMobile: false, hasTouch: false });
  await page.goto('/city/set?city=' + encodeURIComponent('Омск') + '&next=' + encodeURIComponent('/new'));
  await page.getByRole('link', { name: 'Кировский', exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.waitForURL((u) => u.pathname === '/new');
  await page.setInputFiles('#photo', photoPath);
  await page.locator('#preview').waitFor({ state: 'visible' });
  await page.locator('#next').focus(); await page.keyboard.press('Enter');
  await page.locator('#title').focus();
  await page.keyboard.type('Бегония');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#progress').textContent(), 'Шаг 3 из 5');
  // радиокнопки: Tab попадает на группу, стрелки выбирают
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.name), 'type');
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(() => document.querySelector('input[name=type]:checked').value), 'swap');
  const outline = await page.evaluate(() => getComputedStyle(document.querySelector('input[name=type]:checked + .radio-box')).outlineStyle);
  assert.equal(outline, 'solid', 'видно, где сейчас фокус');
  await page.locator('#next').focus(); await page.keyboard.press('Enter');
  await page.keyboard.press('Enter'); // условия обмена пропускаем — фокус на заголовке шага, Enter не должен отправить форму
  assert.equal(site.db.adminAll().length, 0);
  await page.locator('#next').click();
  await page.locator('#phone').focus();
  await page.keyboard.type('8 381 222-33-44');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#progress').textContent(), 'Шаг 6 из 6');
  await page.locator('#publish').focus();
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/done\/\d+/);
  const row = site.db.adminAll()[0];
  assert.deepEqual([row.title, row.type, row.phone], ['Бегония', 'swap', '+73812223344']);
});

test('движение и индикаторы загрузки', { skip }, async (t) => {
  const { site, browser, page, errors, photoPath } = await setup(t, { reducedMotion: 'no-preference' }, { limits: { postsPerHour: 100 } });
  const { Visitor } = await import('./helpers.js');
  const seller = new Visitor(site.base);
  for (let i = 1; i <= 6; i++) { site.clock.t += 60_000; await seller.publish({ title: `Цветок ${i}` }); }
  const style = (sel, prop) => page.locator(sel).first().evaluate((el, p) => getComputedStyle(el)[p], prop);

  // главная: зелень в шапке покачивается, плитки появляются, нижние блоки ждут прокрутки
  await page.goto('/');
  assert.match(await style('.top-vine img', 'animationName'), /sway/);
  assert.match(await style('.tile', 'animationName'), /pop/);
  assert.ok(await page.locator('.reveal').count() > 0, 'есть блоки, которые появятся при прокрутке');
  assert.equal(await style('.reveal:not(.in)', 'opacity'), '0');
  await page.waitForFunction(() => [...document.querySelectorAll('.tile')].every((el) => getComputedStyle(el).opacity === '1'));
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.mouse.wheel(0, 4000);
  await page.waitForFunction(() => {
    const below = [...document.querySelectorAll('.reveal')].filter((el) => el.getBoundingClientRect().top < window.innerHeight * 0.9);
    return below.length > 0 && below.every((el) => el.classList.contains('in') && getComputedStyle(el).opacity === '1');
  });
  // фотографии объявлений загрузились и показаны
  await page.waitForFunction(() => [...document.querySelectorAll('.lcard-img')].every((img) => img.complete && !img.classList.contains('is-loading')));

  // медленный переход: сначала полоска сверху, потом цветок с надписью; на новой странице их нет
  await page.goto('/');
  await page.route('**/help', async (route) => { await new Promise((r) => setTimeout(r, 1800)); await route.continue(); });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await watchLoader(page);
  await page.getByRole('link', { name: 'Как пользоваться сайтом' }).click();
  await page.getByRole('heading', { name: 'Как пользоваться сайтом' }).waitFor();
  let seen = await loaderSeen(page);
  assert.ok(seen.going, 'нажатая кнопка показывает, что нажатие принято');
  assert.ok(seen.bar && seen.bar.at < 700, `полоска загрузки появилась быстро: ${JSON.stringify(seen.bar)}`);
  assert.ok(seen.veil && seen.veil.shown && seen.veil.at >= 800 && seen.veil.at < 1800, `цветок появился, когда ждать пришлось долго: ${JSON.stringify(seen.veil)}`);
  assert.equal(seen.veil.text, 'Загружаем…');
  assert.equal(await page.locator('.veil.on, .navbar.on').count(), 0);
  await page.unroute('**/help');

  // форма: шаги сменяются с движением вперёд и назад, на «Опубликовать» — кружок ожидания
  await page.goto('/city/set?city=' + encodeURIComponent('Казань'));
  await page.goto('/district/set?d=' + encodeURIComponent('Советский'));
  await page.goto('/new?type=gift');
  await page.setInputFiles('#photo', photoPath);
  await page.locator('#photo-status', { hasText: 'Фотография готова' }).waitFor();
  await page.click('#next');
  assert.match(await style('.step:not([hidden])', 'animationName'), /step-next/);
  await page.click('#back');
  assert.match(await style('.step:not([hidden])', 'animationName'), /step-back/);
  await page.click('#next');
  await page.fill('#title', 'Алоэ');
  await page.click('#next');
  await page.fill('#phone', '8 912 345-67-89');
  await page.click('#next');
  await page.route('**/new', async (route) => { await new Promise((r) => setTimeout(r, 700)); await route.continue(); });
  await page.click('#publish');
  await page.locator('#publish.is-busy .spinner').waitFor({ state: 'visible', timeout: 600 });
  assert.match(await style('#publish .spinner', 'animationName'), /spin/);
  assert.match(await page.locator('#publish').textContent(), /Отправляем/);

  // «Готово»: падают лепестки
  await page.waitForURL(/\/done\/\d+$/);
  await page.locator('.hero-done').waitFor();
  assert.equal(await page.locator('.petals .petal').count(), 18);
  assert.match(await style('.petal', 'animationName'), /petal/);
  assert.deepEqual(errors, []);
});

test('если в телефоне включено «уменьшить движение», страница стоит спокойно', { skip }, async (t) => {
  const { site, page, errors } = await setup(t, {}, { limits: { postsPerHour: 100 } });
  const { Visitor } = await import('./helpers.js');
  const seller = new Visitor(site.base);
  for (let i = 1; i <= 6; i++) { site.clock.t += 60_000; await seller.publish({ title: `Цветок ${i}` }); }
  await page.goto('/');
  const moving = await page.evaluate(() => [...document.querySelectorAll('body *')].filter((el) => getComputedStyle(el).animationName !== 'none').map((el) => el.className || el.tagName));
  assert.deepEqual(moving, [], 'ничего не движется');
  assert.equal(await page.locator('.reveal').count(), 0, 'ничего не спрятано до прокрутки');
  // но индикатор загрузки при медленном переходе всё равно виден
  await page.route('**/help', async (route) => { await new Promise((r) => setTimeout(r, 1800)); await route.continue(); });
  await watchLoader(page);
  await page.getByRole('link', { name: 'Как пользоваться сайтом' }).click();
  await page.getByRole('heading', { name: 'Как пользоваться сайтом' }).waitFor();
  const seen = await loaderSeen(page);
  assert.ok(seen.veil && seen.veil.shown, `цветок с надписью «Загружаем…» показан: ${JSON.stringify(seen)}`);
  assert.deepEqual(errors, []);
});
