import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import process from 'node:process';
import { SCHEMA_SQL } from './schema.js';

export type DB = Database.Database;

/**
 * Открывает (и при необходимости создаёт) базу и применяет схему.
 * Передай ':memory:' для изолированных тестов.
 */
export function createDb(dbPath: string): DB {
  let finalPath = dbPath;
  if (dbPath !== ':memory:') {
    finalPath = isAbsolute(dbPath) ? dbPath : resolve(process.cwd(), dbPath);
    mkdirSync(dirname(finalPath), { recursive: true });
  }
  const db = new Database(finalPath);
  db.pragma('journal_mode = WAL');
  db.exec(SCHEMA_SQL);
  migrate(db);
  return db;
}

/** Идемпотентные миграции для баз, созданных старыми версиями. */
function migrate(db: DB): void {
  const cols = db.prepare('PRAGMA table_info(chats)').all() as { name: string }[];
  if (cols.length > 0 && !cols.some((c) => c.name === 'subject')) {
    db.exec('ALTER TABLE chats ADD COLUMN subject TEXT');
  }
  if (cols.length > 0 && !cols.some((c) => c.name === 'soft_mode')) {
    db.exec('ALTER TABLE chats ADD COLUMN soft_mode INTEGER NOT NULL DEFAULT 0');
  }
}
