import type { DB } from '../connection.js';

export interface MuteEntry {
  chatJid: string;
  until: number;
}

/**
 * Активные мьюты групп. Хранятся в БД, поэтому переживают перезапуск бота:
 * после старта планировщик дочитает просроченные и снимет их.
 */
export class MutesRepo {
  constructor(private readonly db: DB) {}

  set(chatJid: string, untilMs: number): void {
    this.db
      .prepare(
        `INSERT INTO mutes (chat_jid, until) VALUES (?, ?)
         ON CONFLICT(chat_jid) DO UPDATE SET until = excluded.until`,
      )
      .run(chatJid, untilMs);
  }

  /** unix-ms окончания мьюта или null, если мьюта нет. */
  get(chatJid: string): number | null {
    const row = this.db
      .prepare('SELECT until FROM mutes WHERE chat_jid = ?')
      .get(chatJid) as { until: number } | undefined;
    return row ? row.until : null;
  }

  clear(chatJid: string): void {
    this.db.prepare('DELETE FROM mutes WHERE chat_jid = ?').run(chatJid);
  }

  /** Все мьюты, срок которых истёк к моменту nowMs. */
  listExpired(nowMs: number): MuteEntry[] {
    return this.db
      .prepare('SELECT chat_jid AS chatJid, until FROM mutes WHERE until <= ?')
      .all(nowMs) as MuteEntry[];
  }
}
