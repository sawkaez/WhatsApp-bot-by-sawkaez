import type { DB } from '../connection.js';
import type { AdminLogEvent, EventBus } from '../events.js';

export interface AdminLogRow {
  id: number;
  chatJid: string;
  userJid: string;
  kind: string;
  detail: string;
  createdAt: number;
}

/** Журнал срабатываний модерации: пишет в SQLite и публикует события в шину. */
export class AdminLogRepo {
  constructor(
    private readonly db: DB,
    private readonly bus?: EventBus,
  ) {}

  /** Записать событие и опубликовать подписчикам. Возвращает id записи. */
  add(chatJid: string, userJid: string, kind: string, detail: string): number {
    const res = this.db
      .prepare('INSERT INTO admin_log (chat_jid, user_jid, kind, detail) VALUES (?, ?, ?, ?)')
      .run(chatJid, userJid, kind, detail);
    const id = Number(res.lastInsertRowid);
    this.bus?.emit({
      id,
      chatJid,
      userJid,
      kind,
      detail,
      createdAt: Math.floor(Date.now() / 1000),
    });
    return id;
  }

  /** Последние N записей (для первичной отрисовки лога). */
  latest(limit = 100): AdminLogRow[] {
    return this.db
      .prepare(
        `SELECT id, chat_jid AS chatJid, user_jid AS userJid, kind, detail, created_at AS createdAt
         FROM admin_log ORDER BY id DESC LIMIT ?`,
      )
      .all(limit) as AdminLogRow[];
  }

  /** Записи с id больше указанного (для SSE-reconnect). */
  since(id: number, limit = 200): AdminLogRow[] {
    return this.db
      .prepare(
        `SELECT id, chat_jid AS chatJid, user_jid AS userJid, kind, detail, created_at AS createdAt
         FROM admin_log WHERE id > ? ORDER BY id ASC LIMIT ?`,
      )
      .all(id, limit) as AdminLogRow[];
  }

  /** Подсчёт по типам за последние N часов (для карточек статистики). */
  countsByKind(hours = 24): Record<string, number> {
    const rows = this.db
      .prepare(
        `SELECT kind, COUNT(*) AS n FROM admin_log
         WHERE created_at >= unixepoch() - ? * 3600
         GROUP BY kind`,
      )
      .all(hours) as { kind: string; n: number }[];
    return Object.fromEntries(rows.map((r) => [r.kind, r.n]));
  }
}
