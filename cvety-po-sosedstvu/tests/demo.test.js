// Проверка версии «одним файлом» (demo/cvety-po-sosedstvu.html): открываем её прямо с диска, без сервера.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { jpeg } from './helpers.js';
import { buildDemo } from '../scripts/build-demo.mjs';

const require = createRequire(import.meta.url);
let chromium = null;
try { ({ chromium } = require('playwright')); } catch { /* нет Playwright — пропускаем */ }
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const SHOTS = process.env.SHOTS_DIR || '';
const skip = chromium ? false : 'Playwright не установлен';

async function checkPage(page, label) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 0, `горизонтальная прокрутка на «${label}»: ${overflow}px`);
  await page.evaluate(axeSource);
  const result = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'] }));
  assert.deepEqual(result.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`), [], `доступность (${label})`);
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `demo-${label}.png`), fullPage: true }); }
}

test('один файл: открывается с диска и проходит весь путь без сервера', { skip }, async (t) => {
  const file = await buildDemo();
  const html = fs.readFileSync(file, 'utf8');
  assert.ok(!/<(script|link|img)[^>]+(src|href)="(https?:)?\/\//.test(html), 'файл ничего не грузит из интернета');
  assert.ok(html.length < 2_500_000, `файл с картинками внутри не больше 2,5 МБ: ${html.length}`);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cvety-demo-'));
  const photoPath = path.join(tmp, 'fialka.jpg');
  fs.writeFileSync(photoPath, await jpeg({ width: 3000, height: 2000, color: '#7b4fa3' }));
  const profile = path.join(tmp, 'profile');
  const context = await chromium.launchPersistentContext(profile, { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, locale: 'ru-RU', reducedMotion: 'reduce' });
  t.after(async () => { await context.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
  const page = context.pages()[0] ?? await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('requestfailed', (r) => errors.push(`не загрузилось: ${r.url()}`));
  const requests = [];
  page.on('request', (r) => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) requests.push(r.url()); });

  await page.goto(pathToFileURL(file).href);
  assert.deepEqual(await page.locator('.tile-name').allTextContents(), ['Купить цветы', 'Продать цветы', 'Обменяться цветами', 'Отдать бесплатно']);
  assert.match(await page.locator('.demo-note').textContent(), /Это демонстрация сайта/);
  await checkPage(page, 'главная');

  // лента с примерами, карточка, телефон
  await page.getByRole('link', { name: /Купить цветы/ }).click();
  assert.deepEqual(await page.locator('.lcard-title').allTextContents(), ['Фиалка узамбарская', 'Монстера', 'Орхидея', 'Рассада помидоров']);
  assert.ok(await page.locator('.lcard-img').first().evaluate((img) => img.complete && img.naturalWidth > 0), 'картинки примеров видны');
  await checkPage(page, 'лента');
  await page.getByRole('link', { name: /Фиалка узамбарская/ }).click();
  assert.match(await page.locator('.terms').textContent(), /150/);
  await page.getByRole('button', { name: /Показать телефон/ }).click();
  assert.match(await page.locator('.phone-number').textContent(), /8 \(000\) 000-00-00/);
  await checkPage(page, 'объявление');

  // кнопка «назад» в браузере возвращает в ленту
  await page.goBack();
  await page.locator('.lcard').first().waitFor();
  assert.match(await page.locator('h1').textContent(), /Цветы на продажу/);

  // продать: город → район → пошаговая форма
  await page.getByRole('link', { name: /На главную/ }).click();
  await page.getByRole('link', { name: /Продать цветы/ }).click();
  await page.getByRole('link', { name: 'Казань', exact: true }).click();
  await page.getByRole('link', { name: 'Советский', exact: true }).click();
  assert.equal(await page.locator('#progress').textContent(), 'Шаг 1 из 5');
  await page.getByRole('button', { name: /Дальше/ }).click();
  assert.match(await page.locator('#step-error').textContent(), /Добавьте фотографию растения/);
  await page.setInputFiles('#photo-cam', photoPath);
  await page.locator('#preview').waitFor({ state: 'visible' });
  await checkPage(page, 'шаг-фото');
  await page.getByRole('button', { name: /Дальше/ }).click();
  await page.fill('#title', 'Моя монстера');
  await page.getByRole('button', { name: /Дальше/ }).click();
  await page.fill('#price', '500');
  await page.getByRole('button', { name: /Дальше/ }).click();
  assert.equal(await page.locator('#district').inputValue(), 'Советский');
  await page.fill('#phone', '123');
  await page.getByRole('button', { name: /Дальше/ }).click();
  assert.match(await page.locator('#step-error').textContent(), /Напишите номер телефона полностью/);
  await page.fill('#phone', '8 917 222-33-44');
  await page.getByRole('button', { name: /Дальше/ }).click();
  await page.getByRole('button', { name: /Опубликовать/ }).click();
  await page.getByRole('heading', { name: 'Объявление опубликовано!' }).waitFor();
  await checkPage(page, 'готово');

  // объявление в ленте, со своей фотографией
  await page.getByRole('link', { name: 'На главную' }).last().click();
  await page.getByRole('link', { name: /Купить цветы/ }).click();
  assert.equal((await page.locator('.lcard-title').allTextContents())[0], 'Моя монстера');
  const img = await page.locator('.lcard-img').first().evaluate((i) => ({ ok: i.complete && i.naturalWidth > 0, w: i.naturalWidth, jpeg: i.src.startsWith('data:image/jpeg') }));
  assert.deepEqual(img, { ok: true, w: 1000, jpeg: true });
  assert.match(await page.locator('.loc-text').textContent(), /Казань.*Советский/);

  // после закрытия и повторного открытия файла всё на месте
  await page.goto('about:blank');
  await page.goto(pathToFileURL(file).href);
  await page.getByRole('link', { name: /Мои объявления/ }).first().click();
  assert.match(await page.locator('.my-title').textContent(), /Моя монстера/);
  await checkPage(page, 'мои');
  await page.getByRole('link', { name: 'Убрать объявление' }).click();
  await page.getByRole('button', { name: 'Да, убрать' }).click();
  assert.match(await page.locator('[role=status]').textContent(), /Объявление убрано/);
  assert.match(await page.locator('.empty').textContent(), /У вас пока нет объявлений/);

  // обмен, подарок, помощь, крупный шрифт
  await page.getByRole('link', { name: 'Главная' }).click();
  await page.getByRole('link', { name: /Обменяться цветами/ }).click();
  await page.getByRole('link', { name: /Посмотреть, что предлагают/ }).click();
  assert.deepEqual(await page.locator('.lcard-title').allTextContents(), ['Герань красная', 'Каланхоэ']);
  await page.getByRole('link', { name: 'Дарят', exact: true }).click();
  assert.deepEqual(await page.locator('.lcard-title').allTextContents(), ['Алоэ', 'Декабрист']);
  await page.getByRole('link', { name: /Текст крупнее/ }).click();
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).fontSize), '24px');
  await checkPage(page, 'крупно');
  await page.getByRole('link', { name: 'Помощь' }).click();
  assert.match(await page.locator('h1').textContent(), /Как пользоваться сайтом/);

  assert.deepEqual(errors, [], 'ошибок в браузере нет');
  assert.deepEqual(requests, [], 'страница никуда не обращается по сети');
});

test('один файл: работает и там, где память браузера недоступна', { skip }, async (t) => {
  const file = await buildDemo();
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await (await browser.newContext({ viewport: { width: 390, height: 780 }, reducedMotion: 'reduce' })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // как во встроенном окне просмотра: localStorage и история запрещены
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } });
    window.history.pushState = () => { throw new DOMException('denied', 'SecurityError'); };
  });
  await page.goto(pathToFileURL(file).href);
  assert.equal(await page.locator('.tile').count(), 4);
  assert.match(await page.locator('.demo-note').textContent(), /пропадут, когда вы закроете страницу/);
  await page.getByRole('link', { name: /Отдать бесплатно/ }).click();
  await page.fill('#custom-city', 'тверь');
  await page.getByRole('button', { name: 'Выбрать этот город' }).click();
  await page.getByRole('button', { name: 'Готово' }).click();
  assert.equal(await page.locator('#progress').textContent(), 'Шаг 1 из 4');
  await page.getByRole('link', { name: /На главную/ }).click();
  assert.match(await page.locator('.loc-text').textContent(), /Тверь/);
  assert.deepEqual(errors, []);
});
