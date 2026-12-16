/**
 * Персистентный резолвер LID ↔ телефонный JID.
 * В эпоху LID-адресации (Baileys v7) одно и то же устройство может приходить
 * то как @lid, то как @s.whatsapp.net — без маппинга матчинг админов/себя
 * по цифрам не срабатывает. Наполняется из событий lid-mapping.update и
 * из metadata участников (поля lid/phoneNumber).
 */
export class LidMappingsRepo {
    db;
    constructor(db) {
        this.db = db;
    }
    /** Записать пару (идемпотентно). */
    upsert(lid, pn) {
        if (!lid || !pn)
            return;
        this.db
            .prepare(`INSERT INTO lid_mappings (lid, pn) VALUES (?, ?)
         ON CONFLICT(lid) DO UPDATE SET pn = excluded.pn, updated_at = unixepoch()`)
            .run(lid, pn);
    }
    /** pn по lid, если известен. */
    pnFor(lid) {
        const row = this.db.prepare('SELECT pn FROM lid_mappings WHERE lid = ?').get(lid);
        return row?.pn ?? null;
    }
    /** lid по pn, если известен. */
    lidFor(pn) {
        const row = this.db.prepare('SELECT lid FROM lid_mappings WHERE pn = ?').get(pn);
        return row?.lid ?? null;
    }
    /** Все известные алиасы jid: сам jid + его LID/PN-форма, если есть. */
    aliases(jid) {
        const out = new Set([jid]);
        const pn = this.pnFor(jid);
        if (pn)
            out.add(pn);
        const lid = this.lidFor(jid);
        if (lid)
            out.add(lid);
        return [...out];
    }
}
//# sourceMappingURL=lidMappings.js.map