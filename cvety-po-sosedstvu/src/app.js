import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import sharp from 'sharp';

import { openDb } from './db.js';
import { cityNames, findCity, canonCity, canonDistrict, placeKey } from './cities.js';
import { TYPES, validateListing, formatPhone } from './validate.js';
import * as views from './views.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const PAGE_SIZE = 12;
const HOME_RECENT = 4; // сколько свежих объявлений показывать на главной
const MAX_UPLOAD = 15 * 1024 * 1024;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const YEAR_S = 365 * 24 * 60 * 60;

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function parseCookies(header) {
  const out = {};
  for (const part of String(header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (!k || k in out) continue;
    try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* испорченная кука — пропускаем */ }
  }
  return out;
}

/** Разрешаем возврат только на страницы этого же сайта. */
export function safeNext(next, fallback = '/') {
  if (typeof next !== 'string') return fallback;
  const s = next;
  if (!s.startsWith('/') || s.startsWith('//') || /[\\\u0000-\u001F]/.test(s) || s.length > 300) return fallback;
  return s;
}

/** Простой ограничитель частоты: не больше max событий за windowMs с одного ключа. */
function createLimiter() {
  const hits = new Map();
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
  }, 10 * 60 * 1000);
  timer.unref();
  return {
    /** true, если событие разрешено (и засчитано). */
    take(key, max, windowMs) {
      const now = Date.now();
      let e = hits.get(key);
      if (!e || e.reset <= now) { e = { n: 0, reset: now + windowMs }; hits.set(key, e); }
      if (e.n >= max) return false;
      e.n++;
      return true;
    },
    stop: () => clearInterval(timer),
  };
}

export function createApp(options = {}) {
  const {
    storageDir = path.join(__dirname, '..', 'storage'),
    now = () => Date.now(),
    adminPassword = '',
    trustProxy = false,
    limits: limitOverrides = {},
  } = options;
  const limits = { postsPerHour: 10, phonesPerHour: 40, reportsPerHour: 10, ...limitOverrides };

  const uploadDir = path.join(storageDir, 'uploads');
  fs.mkdirSync(uploadDir, { recursive: true });
  const db = openDb(path.join(storageDir, 'cvety.db'));
  const limiter = createLimiter();
  const assetVersion = sha256(['style.css', 'app.js'].map((f) => fs.readFileSync(path.join(PUBLIC_DIR, f))).join('')).slice(0, 10);

  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', trustProxy);

  // ── Заголовки безопасности ────────────────────────────────────────────────
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
    });
    next();
  });

  app.use('/static', express.static(PUBLIC_DIR, { maxAge: '30d', immutable: true, index: false }));
  app.use('/uploads', express.static(uploadDir, { maxAge: '30d', immutable: true, index: false, dotfiles: 'deny' }));
  app.get('/healthz', (req, res) => res.type('text').send('ok'));
  app.get('/robots.txt', (req, res) => res.type('text').send('User-agent: *\nDisallow: /new\nDisallow: /my\nDisallow: /admin\nDisallow: /city\nDisallow: /district\n'));

  // ── Общий контекст запроса: куки, город, размер шрифта ────────────────────
  app.use((req, res, next) => {
    const c = parseCookies(req.headers.cookie);
    const city = canonCity(c.city);
    const district = city ? canonDistrict(city, c.district) : '';
    req.ctx = {
      cookies: c,
      big: c.big === '1',
      city,
      district,
      path: safeNext(req.originalUrl),
      assetVersion,
      ownerHash: /^[a-f0-9]{64}$/.test(c.owner ?? '') ? sha256(c.owner) : '',
    };
    res.set('Cache-Control', 'no-store');
    next();
  });

  // ── Защита от чужих сайтов: менять данные можно только со своих страниц ───
  app.use((req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') return next();
    const site = req.get('sec-fetch-site');
    let foreign = false;
    if (site) {
      foreign = site === 'cross-site';
    } else {
      const origin = req.get('origin');
      if (origin) {
        let host = null;
        try { host = new URL(origin).host; } catch { /* «null» и мусор считаем чужими */ }
        const ours = [req.get('host'), trustProxy ? req.get('x-forwarded-host') : null].filter(Boolean);
        foreign = !host || !ours.includes(host);
      }
    }
    if (foreign) return res.status(403).send(views.messagePage(req.ctx, { title: 'Не получилось', text: 'Пожалуйста, откройте сайт заново и попробуйте ещё раз.' }));
    next();
  });

  const setCookie = (req, res, name, value, { maxAge = YEAR_S, httpOnly = false } = {}) => {
    res.cookie(name, value, { maxAge: maxAge * 1000, httpOnly, sameSite: 'lax', secure: req.secure, path: '/' });
  };
  const clientIp = (req) => req.ip || req.socket.remoteAddress || 'unknown';
  // Частая ошибка при установке: сайт стоит за прокси, а TRUST_PROXY не задан — тогда все
  // посетители выглядят как один адрес и быстро упираются в общие ограничения.
  let proxyWarned = false;
  app.use((req, res, next) => {
    if (!trustProxy && !proxyWarned && req.headers['x-forwarded-for']) {
      proxyWarned = true;
      console.warn('Внимание: запросы идут через прокси, но TRUST_PROXY не задан. Задайте TRUST_PROXY=1, иначе ограничения частоты будут общими для всех посетителей.');
    }
    next();
  });
  const isLive = (l) => l && l.status === 'active' && l.expires_at > now();
  const parseId = (s) => (/^[1-9]\d{0,14}$/.test(s) ? Number(s) : null);

  function deletePhotos(photo) {
    if (!/^[a-f0-9]{32}$/.test(photo)) return;
    for (const f of [`${photo}.jpg`, `${photo}_s.jpg`]) fs.rm(path.join(uploadDir, f), { force: true }, () => {});
  }

  // ── Главная и простые страницы ────────────────────────────────────────────
  app.get('/', (req, res) => {
    const recent = db.feed({ type: '', city: req.ctx.city, district: req.ctx.district, now: now(), limit: HOME_RECENT, offset: 0 }).slice(0, HOME_RECENT);
    res.send(views.homePage(req.ctx, { recent }));
  });
  app.get('/tips/:slug', (req, res, next) => {
    const page = views.tipPage(req.ctx, req.params.slug);
    if (!page) return next();
    res.send(page);
  });
  app.get('/exchange', (req, res) => res.send(views.exchangePage(req.ctx)));
  app.get('/help', (req, res) => res.send(views.helpPage(req.ctx)));

  app.get('/font', (req, res) => {
    setCookie(req, res, 'big', req.query.size === 'big' ? '1' : '0');
    res.redirect(303, safeNext(req.query.next));
  });

  // ── Выбор города и района ─────────────────────────────────────────────────
  const isPosting = (next) => next === '/new' || next.startsWith('/new?');

  app.get('/city', (req, res) => {
    const next = safeNext(req.query.next);
    const known = new Set(cityNames.map(placeKey));
    const extraCities = db.citiesWithListings(now()).map((r) => r.city).filter((c) => !known.has(placeKey(c)));
    res.send(views.cityPage(req.ctx, { cities: cityNames, extraCities, next, forPosting: isPosting(next), error: req.query.err ? 'Напишите название города буквами.' : '' }));
  });

  app.get('/city/set', (req, res) => {
    const next = safeNext(req.query.next);
    if (req.query.all) {
      res.clearCookie('city', { path: '/' });
      res.clearCookie('district', { path: '/' });
      return res.redirect(303, next);
    }
    const city = canonCity(typeof req.query.city === 'string' ? req.query.city : '');
    if (!city) return res.redirect(303, '/city?' + new URLSearchParams({ next, err: '1' }));
    setCookie(req, res, 'city', city);
    res.clearCookie('district', { path: '/' });
    res.redirect(303, '/district?' + new URLSearchParams({ next }));
  });

  app.get('/district', (req, res) => {
    const next = safeNext(req.query.next);
    if (!req.ctx.city) return res.redirect(303, '/city?' + new URLSearchParams({ next }));
    const city = findCity(req.ctx.city);
    res.send(views.districtPage(req.ctx, { districts: city?.districts ?? null, next, forPosting: isPosting(next) }));
  });

  app.get('/district/set', (req, res) => {
    const next = safeNext(req.query.next);
    if (!req.ctx.city) return res.redirect(303, '/city?' + new URLSearchParams({ next }));
    const d = req.query.all ? '' : canonDistrict(req.ctx.city, typeof req.query.d === 'string' ? req.query.d : '');
    if (d) setCookie(req, res, 'district', d);
    else res.clearCookie('district', { path: '/' });
    res.redirect(303, next);
  });

  // ── Лента объявлений ──────────────────────────────────────────────────────
  app.get('/list', (req, res) => {
    const type = TYPES.includes(req.query.type) ? req.query.type : '';
    const page = Math.min(Math.max(parseInt(req.query.page, 10) || 1, 1), 1000);
    const rows = db.feed({ type, city: req.ctx.city, district: req.ctx.district, now: now(), limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE });
    res.send(views.listPage(req.ctx, { type, items: rows.slice(0, PAGE_SIZE), page, hasNext: rows.length > PAGE_SIZE, now: now() }));
  });

  // ── Страница объявления ───────────────────────────────────────────────────
  function loadLive(req, res) {
    const id = parseId(req.params.id);
    const l = id ? db.get(id) : null;
    if (!l) { res.status(404).send(views.gonePage(req.ctx)); return null; }
    const isOwner = !!req.ctx.ownerHash && l.owner_hash === req.ctx.ownerHash;
    if (!isLive(l) && !(isOwner && l.status === 'active')) { res.status(410).send(views.gonePage(req.ctx)); return null; }
    return { l, isOwner };
  }

  app.get('/l/:id', (req, res) => {
    const r = loadLive(req, res);
    if (r) res.send(views.listingPage(req.ctx, { ...r, now: now() }));
  });

  app.post('/l/:id/phone', (req, res) => {
    const r = loadLive(req, res);
    if (!r) return;
    const ok = limiter.take('phone:' + clientIp(req), limits.phonesPerHour, HOUR);
    res.status(ok ? 200 : 429).send(views.listingPage(req.ctx, { ...r, now: now(), showPhone: ok, phoneLimited: !ok }));
  });

  app.post('/l/:id/report', (req, res) => {
    const r = loadLive(req, res);
    if (!r) return;
    const ip = clientIp(req);
    // одна жалоба на объявление с одного адреса в сутки
    if (limiter.take(`report1:${r.l.id}:${ip}`, 1, DAY) && limiter.take('report:' + ip, limits.reportsPerHour, HOUR)) db.report(r.l.id);
    res.send(views.listingPage(req.ctx, { ...r, now: now(), reported: true }));
  });

  // ── Новое объявление ──────────────────────────────────────────────────────
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD, files: 1, fields: 20, fieldSize: 20_000, parts: 30 },
  }).single('photo');

  async function savePhoto(buffer) {
    const name = crypto.randomBytes(16).toString('hex');
    const base = sharp(buffer, { failOn: 'error', limitInputPixels: 80_000_000 }).rotate();
    try {
      await base.clone().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toFile(path.join(uploadDir, `${name}.jpg`));
      await base.clone().resize(480, 480, { fit: 'cover' }).jpeg({ quality: 78, mozjpeg: true }).toFile(path.join(uploadDir, `${name}_s.jpg`));
    } catch (e) {
      deletePhotos(name);
      throw e;
    }
    return name;
  }

  app.get('/new', (req, res) => {
    const preset = TYPES.includes(req.query.type) ? req.query.type : '';
    if (!req.ctx.city) return res.redirect(303, '/city?' + new URLSearchParams({ next: req.ctx.path }));
    // Метку «хозяина» выдаём уже при открытии формы: если ответ на отправку потеряется
    // из-за плохой связи, повторная отправка всё равно узнает своё объявление.
    if (!req.ctx.ownerHash) setCookie(req, res, 'owner', crypto.randomBytes(32).toString('hex'), { maxAge: 2 * YEAR_S, httpOnly: true });
    const last = req.ctx.ownerHash ? db.lastOfOwner(req.ctx.ownerHash) : null;
    res.send(views.newPage(req.ctx, {
      preset,
      districts: findCity(req.ctx.city)?.districts ?? null,
      values: last ? { phone: formatPhone(last.phone) } : {},
      nonce: crypto.randomBytes(16).toString('hex'),
    }));
  });

  app.post('/new', (req, res, next) => {
    upload(req, res, async (uploadErr) => {
      try {
        const wantsJson = (req.get('accept') ?? '').includes('application/json');
        const body = req.body ?? {};
        const preset = TYPES.includes(req.query.type) ? req.query.type : '';
        const fail = (status, errors, formError) => {
          if (wantsJson) return res.status(status).json({ ok: false, errors, formError });
          const city = canonCity(body.city) || req.ctx.city;
          if (!city) return res.redirect(303, '/city?' + new URLSearchParams({ next: '/new' }));
          const ctx = { ...req.ctx, city, district: '' };
          res.status(status).send(views.newPage(ctx, {
            preset, values: body, errors, formError,
            districts: findCity(city)?.districts ?? null,
            nonce: /^[a-f0-9]{32}$/.test(body.nonce ?? '') ? body.nonce : crypto.randomBytes(16).toString('hex'),
          }));
        };

        if (uploadErr) {
          if (uploadErr instanceof multer.MulterError) {
            const msg = uploadErr.code === 'LIMIT_FILE_SIZE'
              ? 'Фотография слишком большая. Пожалуйста, выберите другую.'
              : 'Не получилось принять фотографию. Пожалуйста, выберите другую.';
            return fail(400, { photo: msg });
          }
          return fail(400, {}, 'Не получилось отправить объявление. Попробуйте ещё раз.');
        }

        // Повторная отправка той же формы (двойное нажатие, плохая связь) — не создаём дубль.
        const nonce = /^[a-f0-9]{32}$/.test(body.nonce ?? '') ? body.nonce : '';
        const dup = db.getByNonce(nonce);
        if (dup) {
          const mine = req.ctx.ownerHash && dup.owner_hash === req.ctx.ownerHash;
          const url = mine ? `/done/${dup.id}` : `/l/${dup.id}`;
          return wantsJson ? res.json({ ok: true, url }) : res.redirect(303, url);
        }

        const { values, errors } = validateListing(body, { hasPhoto: !!req.file?.size });
        if (Object.keys(errors).length) return fail(400, errors);

        if (!limiter.take('post:' + clientIp(req), limits.postsPerHour, HOUR)) {
          return fail(429, {}, 'Вы разместили много объявлений подряд. Пожалуйста, подождите час и попробуйте снова.');
        }

        let photo;
        try {
          photo = await savePhoto(req.file.buffer);
        } catch {
          return fail(400, { photo: 'Не получилось прочитать фотографию. Пожалуйста, сделайте или выберите другую.' });
        }

        let ownerToken = /^[a-f0-9]{64}$/.test(req.ctx.cookies.owner ?? '') ? req.ctx.cookies.owner : '';
        if (!ownerToken) ownerToken = crypto.randomBytes(32).toString('hex');
        let id;
        try {
          id = db.create(values, { photo, ownerHash: sha256(ownerToken), nonce: nonce || null, now: now() });
        } catch (e) {
          deletePhotos(photo);
          const twin = db.getByNonce(nonce); // вторая копия той же отправки пришла одновременно
          if (!twin) throw e;
          const url = twin.owner_hash === sha256(ownerToken) ? `/done/${twin.id}` : `/l/${twin.id}`;
          return wantsJson ? res.json({ ok: true, url }) : res.redirect(303, url);
        }
        setCookie(req, res, 'owner', ownerToken, { maxAge: 2 * YEAR_S, httpOnly: true });
        // запоминаем место, чтобы в следующий раз не спрашивать
        setCookie(req, res, 'city', values.city);
        if (values.district) setCookie(req, res, 'district', values.district);
        return wantsJson ? res.status(201).json({ ok: true, url: `/done/${id}` }) : res.redirect(303, `/done/${id}`);
      } catch (e) {
        next(e);
      }
    });
  });

  app.get('/done/:id', (req, res) => {
    const id = parseId(req.params.id);
    const l = id ? db.get(id) : null;
    if (!l || l.status !== 'active' || !req.ctx.ownerHash || l.owner_hash !== req.ctx.ownerHash) return res.redirect(303, '/my');
    res.send(views.donePage(req.ctx, { l }));
  });

  // ── Мои объявления ────────────────────────────────────────────────────────
  const FLASH = { removed: 'Объявление убрано.', renewed: 'Объявление снова показывается на сайте.' };

  app.get('/my', (req, res) => {
    const items = req.ctx.ownerHash ? db.listByOwner(req.ctx.ownerHash) : [];
    res.send(views.myPage(req.ctx, { items, now: now(), flash: FLASH[req.query.ok] ?? '' }));
  });

  function loadOwn(req, res) {
    const id = parseId(req.params.id);
    const l = id ? db.get(id) : null;
    if (!l || l.status !== 'active' || !req.ctx.ownerHash || l.owner_hash !== req.ctx.ownerHash) {
      res.status(404).send(views.gonePage(req.ctx));
      return null;
    }
    return l;
  }

  app.get('/my/:id/remove', (req, res) => {
    const l = loadOwn(req, res);
    if (l) res.send(views.removeConfirmPage(req.ctx, { l }));
  });

  app.post('/my/:id/remove', (req, res) => {
    const l = loadOwn(req, res);
    if (!l) return;
    if (db.remove(l.id)) deletePhotos(l.photo);
    res.redirect(303, '/my?ok=removed');
  });

  app.post('/my/:id/renew', (req, res) => {
    const l = loadOwn(req, res);
    if (!l) return;
    db.renew(l.id, now());
    res.redirect(303, '/my?ok=renewed');
  });

  // ── Управление (только с паролем из ADMIN_PASSWORD) ───────────────────────
  if (adminPassword) {
    const expected = sha256('admin:' + adminPassword);
    const auth = (req, res, next) => {
      const m = /^Basic (.+)$/.exec(req.get('authorization') ?? '');
      let ok = false;
      if (m && limiter.take('admin:' + clientIp(req), 30, HOUR)) {
        const given = sha256(Buffer.from(m[1], 'base64').toString('utf8'));
        ok = crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
      }
      if (!ok) return res.status(401).set('WWW-Authenticate', 'Basic realm="admin", charset="UTF-8"').type('text').send('Нужен пароль');
      next();
    };
    app.get('/admin', auth, (req, res) => res.send(views.adminPage(req.ctx, { items: db.adminAll(), now: now() })));
    app.post('/admin/:id/remove', auth, (req, res) => {
      const id = parseId(req.params.id);
      const l = id ? db.get(id) : null;
      if (l && db.remove(l.id)) deletePhotos(l.photo);
      res.redirect(303, '/admin');
    });
  }

  // ── Уборка: объявления, истёкшие больше месяца назад, удаляем вместе с фото ─
  function cleanup() {
    let n = 0;
    for (const l of db.staleBefore(now() - 30 * DAY)) {
      if (db.remove(l.id)) { deletePhotos(l.photo); n++; }
    }
    return n;
  }
  const cleanupTimer = setInterval(() => { try { cleanup(); } catch (e) { console.error('cleanup failed', e); } }, 6 * HOUR);
  cleanupTimer.unref();

  // ── 404 и ошибки ──────────────────────────────────────────────────────────
  app.use((req, res) => {
    res.status(404).send(views.messagePage(req.ctx, { title: 'Такой страницы нет', text: 'Возможно, вы ошиблись адресом. Вернитесь на главную страницу.' }));
  });
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err?.status >= 400 && err.status < 500) {
      return res.status(err.status).send(views.messagePage(req.ctx ?? { path: '/', assetVersion }, { title: 'Не получилось', text: 'Пожалуйста, вернитесь на главную страницу и попробуйте ещё раз.' }));
    }
    console.error(err);
    if (res.headersSent) return next(err);
    res.status(500).send(views.messagePage(req.ctx ?? { path: '/', assetVersion }, { title: 'Что-то пошло не так', text: 'Это наша ошибка, а не ваша. Пожалуйста, попробуйте ещё раз чуть позже.' }));
  });

  return {
    app,
    db,
    cleanup,
    close() {
      clearInterval(cleanupTimer);
      limiter.stop();
      db.close();
    },
  };
}
