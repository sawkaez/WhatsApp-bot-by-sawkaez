/** Журнал срабатываний модерации: пишет в SQLite и публикует события в шину. */
export class AdminLogRepo {
    db;
    bus;
    constructor(db, bus) {
        this.db = db;
        this.bus = bus;
    }
    /** Записать событие и опубликовать подписчикам. Возвращает id записи. */
    add(chatJid, userJid, kind, detail) {
        const res = this.db
            .prepare('INSERT INTO admin_log (chat_jid, user_jid, kind, detail) VALUES (?, ?, ?, ?)')
            .run(chatJid, userJid, kind, detail);
        const id = Number(res.lastInsertRowid);
        this.bus?.emit({
            id,
            chatJid,
            userJid,
            kind,
            detail,
            createdAt: Math.floor(Date.now() / 1000),
        });
        return id;
    }
    /** Последние N записей (для первичной отрисовки лога). */
    latest(limit = 100) {
        return this.db
            .prepare(`SELECT id, chat_jid AS chatJid, user_jid AS userJid, kind, detail, created_at AS createdAt
         FROM admin_log ORDER BY id DESC LIMIT ?`)
            .all(limit);
    }
    /** Записи с id больше указанного (для SSE-reconnect). */
    since(id, limit = 200) {
        return this.db
            .prepare(`SELECT id, chat_jid AS chatJid, user_jid AS userJid, kind, detail, created_at AS createdAt
         FROM admin_log WHERE id > ? ORDER BY id ASC LIMIT ?`)
            .all(id, limit);
    }
    /** Подсчёт по типам за последние N часов (для карточек статистики). */
    countsByKind(hours = 24) {
        const rows = this.db
            .prepare(`SELECT kind, COUNT(*) AS n FROM admin_log
         WHERE created_at >= unixepoch() - ? * 3600
         GROUP BY kind`)
            .all(hours);
        return Object.fromEntries(rows.map((r) => [r.kind, r.n]));
    }
}
//# sourceMappingURL=adminLog.js.map