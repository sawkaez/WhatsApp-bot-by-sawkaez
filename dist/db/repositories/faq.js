export class FaqRepo {
    db;
    constructor(db) {
        this.db = db;
    }
    add(chatJid, question, answer) {
        const res = this.db
            .prepare('INSERT INTO faq (chat_jid, question, answer) VALUES (?, ?, ?)')
            .run(chatJid, question.trim(), answer.trim());
        return Number(res.lastInsertRowid);
    }
    remove(chatJid, id) {
        return this.db.prepare('DELETE FROM faq WHERE chat_jid = ? AND id = ?').run(chatJid, id).changes > 0;
    }
    list(chatJid) {
        return this.db
            .prepare(`SELECT id, chat_jid AS chatJid, question, answer, created_at AS createdAt
         FROM faq WHERE chat_jid = ? ORDER BY id ASC`)
            .all(chatJid);
    }
    /** Все записи всех групп (для панели). */
    listAll() {
        return this.db
            .prepare(`SELECT id, chat_jid AS chatJid, question, answer, created_at AS createdAt
         FROM faq ORDER BY chat_jid, id`)
            .all();
    }
}
//# sourceMappingURL=faq.js.map