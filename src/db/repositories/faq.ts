import type { DB } from '../connection.js';

export interface FaqEntry {
  id: number;
  chatJid: string;
  question: string;
  answer: string;
  createdAt: number;
}

export class FaqRepo {
  constructor(private readonly db: DB) {}

  add(chatJid: string, question: string, answer: string): number {
    const res = this.db
      .prepare('INSERT INTO faq (chat_jid, question, answer) VALUES (?, ?, ?)')
      .run(chatJid, question.trim(), answer.trim());
    return Number(res.lastInsertRowid);
  }

  remove(chatJid: string, id: number): boolean {
    return this.db.prepare('DELETE FROM faq WHERE chat_jid = ? AND id = ?').run(chatJid, id).changes > 0;
  }

  list(chatJid: string): FaqEntry[] {
    return this.db
      .prepare(
        `SELECT id, chat_jid AS chatJid, question, answer, created_at AS createdAt
         FROM faq WHERE chat_jid = ? ORDER BY id ASC`,
      )
      .all(chatJid) as FaqEntry[];
  }

  /** Все записи всех групп (для панели). */
  listAll(): FaqEntry[] {
    return this.db
      .prepare(
        `SELECT id, chat_jid AS chatJid, question, answer, created_at AS createdAt
         FROM faq ORDER BY chat_jid, id`,
      )
      .all() as FaqEntry[];
  }
}
