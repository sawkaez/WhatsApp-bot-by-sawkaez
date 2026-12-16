import type { DB } from '../connection.js';

export interface WarnLogEntry {
  id: number;
  adminJid: string | null;
  reason: string;
  createdAt: number;
}

export class WarnsRepo {
  private readonly addTx: (
    chatJid: string,
    userJid: string,
    adminJid: string | null,
    reason: string,
  ) => number;

  constructor(private readonly db: DB) {
    // Инкремент счётчика + запись в журнал — атомарно.
    this.addTx = db.transaction(
      (chatJid: string, userJid: string, adminJid: string | null, reason: string): number => {
        db.prepare(
          `INSERT INTO warns (chat_jid, user_jid, count, updated_at)
           VALUES (?, ?, 1, unixepoch())
           ON CONFLICT(chat_jid, user_jid)
           DO UPDATE SET count = count + 1, updated_at = unixepoch()`,
        ).run(chatJid, userJid);
        db.prepare(
          'INSERT INTO warn_log (chat_jid, user_jid, admin_jid, reason) VALUES (?, ?, ?, ?)',
        ).run(chatJid, userJid, adminJid, reason);
        const row = db
          .prepare('SELECT count FROM warns WHERE chat_jid = ? AND user_jid = ?')
          .get(chatJid, userJid) as { count: number };
        return row.count;
      },
    );
  }

  /** Добавить варн. Возвращает актуальное количество варнов пользователя. */
  add(chatJid: string, userJid: string, adminJid: string | null, reason: string): number {
    return this.addTx(chatJid, userJid, adminJid, reason);
  }

  /** Снять один варн (не ниже нуля). Возвращает актуальное количество. */
  remove(chatJid: string, userJid: string): number {
    this.db
      .prepare(
        `INSERT INTO warns (chat_jid, user_jid, count) VALUES (?, ?, 0)
         ON CONFLICT(chat_jid, user_jid)
         DO UPDATE SET count = MAX(count - 1, 0), updated_at = unixepoch()`,
      )
      .run(chatJid, userJid);
    const row = this.db
      .prepare('SELECT count FROM warns WHERE chat_jid = ? AND user_jid = ?')
      .get(chatJid, userJid) as { count: number };
    return row.count;
  }

  get(chatJid: string, userJid: string): number {
    const row = this.db
      .prepare('SELECT count FROM warns WHERE chat_jid = ? AND user_jid = ?')
      .get(chatJid, userJid) as { count: number } | undefined;
    return row?.count ?? 0;
  }

  /** Полный сброс счётчика (после кика или вручную). Журнал сохраняется. */
  reset(chatJid: string, userJid: string): void {
    this.db.prepare('DELETE FROM warns WHERE chat_jid = ? AND user_jid = ?').run(chatJid, userJid);
  }

  /** Все нарушители чата с ненулевым счётчиком (для панели). */
  listByChat(chatJid: string): { userJid: string; count: number; updatedAt: number }[] {
    return this.db
      .prepare(
        `SELECT user_jid AS userJid, count, updated_at AS updatedAt
         FROM warns WHERE chat_jid = ? AND count > 0
         ORDER BY count DESC, user_jid ASC`,
      )
      .all(chatJid) as { userJid: string; count: number; updatedAt: number }[];
  }

  history(chatJid: string, userJid: string, limit = 10): WarnLogEntry[] {
    return this.db
      .prepare(
        `SELECT id, admin_jid AS adminJid, reason, created_at AS createdAt
         FROM warn_log
         WHERE chat_jid = ? AND user_jid = ?
         ORDER BY id DESC
         LIMIT ?`,
      )
      .all(chatJid, userJid, limit) as WarnLogEntry[];
  }
}
