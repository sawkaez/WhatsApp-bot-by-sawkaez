import type { DB } from '../connection.js';

/**
 * Персистентный резолвер LID ↔ телефонный JID.
 * В эпоху LID-адресации (Baileys v7) одно и то же устройство может приходить
 * то как @lid, то как @s.whatsapp.net — без маппинга матчинг админов/себя
 * по цифрам не срабатывает. Наполняется из событий lid-mapping.update и
 * из metadata участников (поля lid/phoneNumber).
 */
export class LidMappingsRepo {
  constructor(private readonly db: DB) {}

  /** Записать пару (идемпотентно). */
  upsert(lid: string, pn: string): void {
    if (!lid || !pn) return;
    this.db
      .prepare(
        `INSERT INTO lid_mappings (lid, pn) VALUES (?, ?)
         ON CONFLICT(lid) DO UPDATE SET pn = excluded.pn, updated_at = unixepoch()`,
      )
      .run(lid, pn);
  }

  /** pn по lid, если известен. */
  pnFor(lid: string): string | null {
    const row = this.db.prepare('SELECT pn FROM lid_mappings WHERE lid = ?').get(lid) as
      | { pn: string }
      | undefined;
    return row?.pn ?? null;
  }

  /** lid по pn, если известен. */
  lidFor(pn: string): string | null {
    const row = this.db.prepare('SELECT lid FROM lid_mappings WHERE pn = ?').get(pn) as
      | { lid: string }
      | undefined;
    return row?.lid ?? null;
  }

  /** Все известные алиасы jid: сам jid + его LID/PN-форма, если есть. */
  aliases(jid: string): string[] {
    const out = new Set<string>([jid]);
    const pn = this.pnFor(jid);
    if (pn) out.add(pn);
    const lid = this.lidFor(jid);
    if (lid) out.add(lid);
    return [...out];
  }
}
