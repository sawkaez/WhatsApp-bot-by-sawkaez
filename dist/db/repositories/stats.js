/** Дневная статистика сообщений по участникам. */
export class StatsRepo {
    db;
    constructor(db) {
        this.db = db;
    }
    trackMessage(chatJid, userJid, day) {
        this.db
            .prepare(`INSERT INTO stats (chat_jid, user_jid, date, messages) VALUES (?, ?, ?, 1)
         ON CONFLICT(chat_jid, user_jid, date) DO UPDATE SET messages = messages + 1`)
            .run(chatJid, userJid, day);
    }
    trackDeleted(chatJid, userJid, day) {
        this.db
            .prepare(`INSERT INTO stats (chat_jid, user_jid, date, deleted) VALUES (?, ?, ?, 1)
         ON CONFLICT(chat_jid, user_jid, date) DO UPDATE SET deleted = deleted + 1`)
            .run(chatJid, userJid, day);
    }
    /** Суммарно за всё время. */
    getUserTotals(chatJid, userJid) {
        const row = this.db
            .prepare(`SELECT COALESCE(SUM(messages), 0) AS messages, COALESCE(SUM(deleted), 0) AS deleted
         FROM stats WHERE chat_jid = ? AND user_jid = ?`)
            .get(chatJid, userJid);
        return { messages: row.messages, deleted: row.deleted };
    }
    /** Топ участников за конкретный день. */
    top(chatJid, day, limit = 10) {
        return this.db
            .prepare(`SELECT user_jid AS userJid, messages, deleted
         FROM stats
         WHERE chat_jid = ? AND date = ?
         ORDER BY messages DESC, user_jid ASC
         LIMIT ?`)
            .all(chatJid, day, limit);
    }
}
//# sourceMappingURL=stats.js.map