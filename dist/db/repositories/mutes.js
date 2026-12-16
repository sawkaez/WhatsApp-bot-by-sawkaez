/**
 * Активные мьюты групп. Хранятся в БД, поэтому переживают перезапуск бота:
 * после старта планировщик дочитает просроченные и снимет их.
 */
export class MutesRepo {
    db;
    constructor(db) {
        this.db = db;
    }
    set(chatJid, untilMs) {
        this.db
            .prepare(`INSERT INTO mutes (chat_jid, until) VALUES (?, ?)
         ON CONFLICT(chat_jid) DO UPDATE SET until = excluded.until`)
            .run(chatJid, untilMs);
    }
    /** unix-ms окончания мьюта или null, если мьюта нет. */
    get(chatJid) {
        const row = this.db
            .prepare('SELECT until FROM mutes WHERE chat_jid = ?')
            .get(chatJid);
        return row ? row.until : null;
    }
    clear(chatJid) {
        this.db.prepare('DELETE FROM mutes WHERE chat_jid = ?').run(chatJid);
    }
    /** Все мьюты, срок которых истёк к моменту nowMs. */
    listExpired(nowMs) {
        return this.db
            .prepare('SELECT chat_jid AS chatJid, until FROM mutes WHERE until <= ?')
            .all(nowMs);
    }
}
//# sourceMappingURL=mutes.js.map