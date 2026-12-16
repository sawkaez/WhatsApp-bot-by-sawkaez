import type { DB } from '../connection.js';

export interface UserStats {
  messages: number;
  deleted: number;
}

export interface TopEntry {
  userJid: string;
  messages: number;
  deleted: number;
}

/** Дневная статистика сообщений по участникам. */
export class StatsRepo {
  constructor(private readonly db: DB) {}

  trackMessage(chatJid: string, userJid: string, day: string): void {
    this.db
      .prepare(
        `INSERT INTO stats (chat_jid, user_jid, date, messages) VALUES (?, ?, ?, 1)
         ON CONFLICT(chat_jid, user_jid, date) DO UPDATE SET messages = messages + 1`,
      )
      .run(chatJid, userJid, day);
  }

  trackDeleted(chatJid: string, userJid: string, day: string): void {
    this.db
      .prepare(
        `INSERT INTO stats (chat_jid, user_jid, date, deleted) VALUES (?, ?, ?, 1)
         ON CONFLICT(chat_jid, user_jid, date) DO UPDATE SET deleted = deleted + 1`,
      )
      .run(chatJid, userJid, day);
  }

  /** Суммарно за всё время. */
  getUserTotals(chatJid: string, userJid: string): UserStats {
    const row = this.db
      .prepare(
        `SELECT COALESCE(SUM(messages), 0) AS messages, COALESCE(SUM(deleted), 0) AS deleted
         FROM stats WHERE chat_jid = ? AND user_jid = ?`,
      )
      .get(chatJid, userJid) as UserStats;
    return { messages: row.messages, deleted: row.deleted };
  }

  /** Топ участников за конкретный день. */
  top(chatJid: string, day: string, limit = 10): TopEntry[] {
    return this.db
      .prepare(
        `SELECT user_jid AS userJid, messages, deleted
         FROM stats
         WHERE chat_jid = ? AND date = ?
         ORDER BY messages DESC, user_jid ASC
         LIMIT ?`,
      )
      .all(chatJid, day, limit) as TopEntry[];
  }
}
