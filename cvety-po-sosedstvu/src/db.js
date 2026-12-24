import { DatabaseSync } from 'node:sqlite';
import { placeKey } from './cities.js';
import { LISTING_DAYS } from './validate.js';

export { LISTING_DAYS };
const DAY = 24 * 60 * 60 * 1000;

export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS listings (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      type         TEXT NOT NULL CHECK (type IN ('sell','swap','gift')),
      title        TEXT NOT NULL,
      description  TEXT NOT NULL DEFAULT '',
      price        INTEGER,
      swap_for     TEXT NOT NULL DEFAULT '',
      city         TEXT NOT NULL,
      city_key     TEXT NOT NULL,
      district     TEXT NOT NULL DEFAULT '',
      district_key TEXT NOT NULL DEFAULT '',
      phone        TEXT NOT NULL,
      photo        TEXT NOT NULL,
      owner_hash   TEXT NOT NULL,
      nonce        TEXT UNIQUE,
      status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','removed')),
      reports      INTEGER NOT NULL DEFAULT 0,
      created_at   INTEGER NOT NULL,
      expires_at   INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_listings_feed ON listings (status, city_key, district_key, created_at);
    CREATE INDEX IF NOT EXISTS idx_listings_owner ON listings (owner_hash);
  `);

  const q = {
    insert: db.prepare(`INSERT INTO listings
      (type, title, description, price, swap_for, city, city_key, district, district_key, phone, photo, owner_hash, nonce, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    byId: db.prepare('SELECT * FROM listings WHERE id = ?'),
    byNonce: db.prepare('SELECT * FROM listings WHERE nonce = ?'),
    byOwner: db.prepare(`SELECT * FROM listings WHERE owner_hash = ? AND status = 'active' ORDER BY created_at DESC, id DESC LIMIT 100`),
    lastOfOwner: db.prepare('SELECT * FROM listings WHERE owner_hash = ? ORDER BY id DESC LIMIT 1'),
    remove: db.prepare(`UPDATE listings SET status = 'removed' WHERE id = ? AND status = 'active'`),
    renew: db.prepare(`UPDATE listings SET expires_at = ?, created_at = ? WHERE id = ? AND status = 'active'`),
    report: db.prepare('UPDATE listings SET reports = reports + 1 WHERE id = ?'),
    customCities: db.prepare(`SELECT city, COUNT(*) AS n FROM listings WHERE status = 'active' AND expires_at > ? GROUP BY city_key ORDER BY city LIMIT 200`),
    stale: db.prepare(`SELECT id, photo FROM listings WHERE (status = 'active' AND expires_at < ?) LIMIT 500`),
    adminAll: db.prepare(`SELECT * FROM listings WHERE status = 'active' ORDER BY reports DESC, created_at DESC LIMIT 500`),
  };

  return {
    raw: db,
    close: () => db.close(),

    create(v, { photo, ownerHash, nonce, now }) {
      const r = q.insert.run(
        v.type, v.title, v.description, v.price, v.swapFor,
        v.city, placeKey(v.city), v.district, placeKey(v.district),
        v.phone, photo, ownerHash, nonce || null, now, now + LISTING_DAYS * DAY,
      );
      return Number(r.lastInsertRowid);
    },
    get: (id) => q.byId.get(id) ?? null,
    getByNonce: (nonce) => (nonce ? q.byNonce.get(nonce) ?? null : null),
    listByOwner: (ownerHash) => q.byOwner.all(ownerHash),
    lastOfOwner: (ownerHash) => q.lastOfOwner.get(ownerHash) ?? null,
    remove: (id) => q.remove.run(id).changes > 0,
    renew: (id, now) => q.renew.run(now + LISTING_DAYS * DAY, now, id).changes > 0,
    report: (id) => q.report.run(id),
    citiesWithListings: (now) => q.customCities.all(now),
    /** Объявления, срок которых истёк раньше указанного момента (для уборки). */
    staleBefore: (ts) => q.stale.all(ts),
    adminAll: () => q.adminAll.all(),

    /** Лента объявлений. Возвращает на одно больше limit, чтобы понять, есть ли следующая страница. */
    feed({ type, city, district, now, limit, offset }) {
      const where = [`status = 'active'`, 'expires_at > ?'];
      const args = [now];
      if (type) { where.push('type = ?'); args.push(type); }
      if (city) { where.push('city_key = ?'); args.push(placeKey(city)); }
      if (city && district) { where.push('district_key = ?'); args.push(placeKey(district)); }
      args.push(limit + 1, offset);
      return db.prepare(`SELECT * FROM listings WHERE ${where.join(' AND ')} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`).all(...args);
    },
  };
}
