import type { DB } from '../connection.js';
import { normalizeDomain } from '../../filters/linkFilter.js';

/** Чатовый белый список доменов для анти-ссылок (команды !allow / !disallow). */
export class WhitelistRepo {
  constructor(private readonly db: DB) {}

  list(chatJid: string): string[] {
    const rows = this.db
      .prepare('SELECT domain FROM whitelist WHERE chat_jid = ? ORDER BY domain')
      .all(chatJid) as { domain: string }[];
    return rows.map((r) => r.domain);
  }

  /**
   * true, если домен реально добавлен (а не был уже в списке).
   * Домен нормализуется ТАК ЖЕ, как в матчере (lowercase, без www. и финальной
   * точки) — иначе «!allow www.GitHub.COM.» не защитил бы ссылки на github.com.
   */
  add(chatJid: string, domain: string): boolean {
    const normalized = normalizeDomain(domain);
    if (normalized === '') return false;
    const res = this.db
      .prepare('INSERT OR IGNORE INTO whitelist (chat_jid, domain) VALUES (?, ?)')
      .run(chatJid, normalized);
    return res.changes > 0;
  }

  /** true, если домен был в списке и удалён. */
  remove(chatJid: string, domain: string): boolean {
    const res = this.db
      .prepare('DELETE FROM whitelist WHERE chat_jid = ? AND domain = ?')
      .run(chatJid, normalizeDomain(domain));
    return res.changes > 0;
  }
}
