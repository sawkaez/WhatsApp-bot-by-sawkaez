import type { DB } from '../connection.js';

export interface BadwordEntry {
  pattern: string;
  isRegex: boolean;
}

interface BadwordRow {
  pattern: string;
  isRegex: number;
}

/** Стоп-слова группы: обычные слова или регулярные выражения. */
export class BadwordsRepo {
  constructor(private readonly db: DB) {}

  list(chatJid: string): BadwordEntry[] {
    const rows = this.db
      .prepare('SELECT pattern, is_regex AS isRegex FROM badwords WHERE chat_jid = ? ORDER BY pattern')
      .all(chatJid) as BadwordRow[];
    return rows.map((r) => ({ pattern: r.pattern, isRegex: r.isRegex === 1 }));
  }

  /** true, если паттерн реально добавлен (а не был уже в списке). */
  add(chatJid: string, pattern: string, isRegex: boolean): boolean {
    const res = this.db
      .prepare('INSERT OR IGNORE INTO badwords (chat_jid, pattern, is_regex) VALUES (?, ?, ?)')
      .run(chatJid, pattern, isRegex ? 1 : 0);
    return res.changes > 0;
  }

  /** true, если паттерн был в списке и удалён. */
  remove(chatJid: string, pattern: string): boolean {
    const res = this.db
      .prepare('DELETE FROM badwords WHERE chat_jid = ? AND pattern = ?')
      .run(chatJid, pattern);
    return res.changes > 0;
  }
}
