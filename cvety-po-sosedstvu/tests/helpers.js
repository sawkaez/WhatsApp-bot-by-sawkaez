import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { createApp } from '../src/app.js';

/** Поднимает сайт на случайном порту во временной папке. Время можно «перематывать» через clock.t. */
export async function startSite(options = {}) {
  const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cvety-test-'));
  const clock = { t: Date.UTC(2026, 5, 15, 9, 0, 0) };
  const site = createApp({ storageDir, now: () => clock.t, ...options });
  const server = await new Promise((resolve) => {
    const s = site.app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    ...site,
    base,
    clock,
    storageDir,
    uploadDir: path.join(storageDir, 'uploads'),
    async stop() {
      await new Promise((r) => { server.closeAllConnections?.(); server.close(r); });
      site.close();
      fs.rmSync(storageDir, { recursive: true, force: true });
    },
  };
}

/** Посетитель со своими куками (как отдельный телефон). */
export class Visitor {
  constructor(base) { this.base = base; this.cookies = new Map(); }

  async request(url, { method = 'GET', body, headers = {}, follow = false } = {}) {
    const h = { ...headers };
    if (this.cookies.size) h.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(this.base + url, { method, body, headers: h, redirect: 'manual' });
    for (const c of res.headers.getSetCookie()) {
      const [pair, ...attrs] = c.split(';');
      const i = pair.indexOf('=');
      const name = pair.slice(0, i).trim();
      const value = pair.slice(i + 1).trim();
      const expired = attrs.some((a) => /^\s*expires=thu, 01 jan 1970/i.test(a)) || value === '';
      if (expired) this.cookies.delete(name); else this.cookies.set(name, value);
    }
    const location = res.headers.get('location');
    if (follow && res.status >= 300 && res.status < 400 && location) return this.request(location, { follow: true });
    const text = await res.text();
    return { status: res.status, location, text, headers: res.headers, setCookie: res.headers.getSetCookie() };
  }
  get(url, opts) { return this.request(url, opts); }
  post(url, body, opts = {}) { return this.request(url, { ...opts, method: 'POST', body }); }

  async chooseLocation(city, district) {
    await this.get('/city/set?' + new URLSearchParams({ city }));
    if (district !== undefined) await this.get('/district/set?' + new URLSearchParams(district ? { d: district } : { all: '1' }));
  }

  /** Отправляет объявление. Возвращает ответ; при успехе в .id — номер объявления. */
  async publish(fields = {}, { photo, json = false, headers = {} } = {}) {
    const data = { type: 'sell', title: 'Фиалка', price: '150', city: 'Москва', district: 'Южный', phone: '8 912 345-67-89', ...fields };
    const fd = new FormData();
    for (const [k, v] of Object.entries(data)) if (v !== undefined) fd.set(k, v);
    const file = photo === undefined ? await jpeg() : photo;
    if (file) fd.set('photo', new Blob([file.data ?? file], { type: file.type ?? 'image/jpeg' }), file.name ?? 'photo.jpg');
    const res = await this.post('/new', fd, { headers: json ? { accept: 'application/json', ...headers } : headers });
    const where = json ? (() => { try { return JSON.parse(res.text).url; } catch { return null; } })() : res.location;
    const m = /^\/done\/(\d+)$/.exec(where ?? '');
    return { ...res, id: m ? Number(m[1]) : null, json: json ? JSON.parse(res.text) : null };
  }
}

export function jpeg({ width = 800, height = 600, color = '#2e8b57' } = {}) {
  return sharp({ create: { width, height, channels: 3, background: color } }).jpeg().toBuffer();
}
export function png({ width = 300, height = 200 } = {}) {
  return sharp({ create: { width, height, channels: 4, background: { r: 200, g: 50, b: 50, alpha: 0.5 } } }).png().toBuffer();
}
