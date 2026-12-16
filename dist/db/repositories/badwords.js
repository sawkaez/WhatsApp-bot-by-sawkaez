/** Стоп-слова группы: обычные слова или регулярные выражения. */
export class BadwordsRepo {
    db;
    constructor(db) {
        this.db = db;
    }
    list(chatJid) {
        const rows = this.db
            .prepare('SELECT pattern, is_regex AS isRegex FROM badwords WHERE chat_jid = ? ORDER BY pattern')
            .all(chatJid);
        return rows.map((r) => ({ pattern: r.pattern, isRegex: r.isRegex === 1 }));
    }
    /** true, если паттерн реально добавлен (а не был уже в списке). */
    add(chatJid, pattern, isRegex) {
        const res = this.db
            .prepare('INSERT OR IGNORE INTO badwords (chat_jid, pattern, is_regex) VALUES (?, ?, ?)')
            .run(chatJid, pattern, isRegex ? 1 : 0);
        return res.changes > 0;
    }
    /** true, если паттерн был в списке и удалён. */
    remove(chatJid, pattern) {
        const res = this.db
            .prepare('DELETE FROM badwords WHERE chat_jid = ? AND pattern = ?')
            .run(chatJid, pattern);
        return res.changes > 0;
    }
}
//# sourceMappingURL=badwords.js.map