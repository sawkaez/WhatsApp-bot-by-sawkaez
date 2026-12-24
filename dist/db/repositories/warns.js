/**
 * Счётчики варнов. WhatsApp адресует одного человека то номером, то LID, поэтому все
 * операции учитывают обе формы: при записи счётчики сливаются под ту, что пришла сейчас.
 */
export class WarnsRepo {
    db;
    aliases;
    addTx;
    removeTx;
    resetTx;
    /** @param aliases все известные формы JID, включая его самого */
    constructor(db, aliases = (jid) => [jid]) {
        this.db = db;
        this.aliases = aliases;
        // Инкремент счётчика + запись в журнал — атомарно.
        this.addTx = db.transaction((chatJid, userJid, adminJid, reason) => {
            const count = this.get(chatJid, userJid) + 1;
            this.replace(chatJid, userJid, count);
            db.prepare('INSERT INTO warn_log (chat_jid, user_jid, admin_jid, reason) VALUES (?, ?, ?, ?)').run(chatJid, userJid, adminJid, reason);
            return count;
        });
        this.removeTx = db.transaction((chatJid, userJid) => {
            const count = Math.max(this.get(chatJid, userJid) - 1, 0);
            this.replace(chatJid, userJid, count);
            return count;
        });
        this.resetTx = db.transaction((chatJid, userJid) => {
            this.deleteAll(chatJid, userJid);
        });
    }
    deleteAll(chatJid, userJid) {
        const del = this.db.prepare('DELETE FROM warns WHERE chat_jid = ? AND user_jid = ?');
        for (const jid of this.aliases(userJid))
            del.run(chatJid, jid);
    }
    /** Записать общий счётчик под userJid, убрав записи под другими формами. */
    replace(chatJid, userJid, count) {
        this.deleteAll(chatJid, userJid);
        this.db
            .prepare('INSERT INTO warns (chat_jid, user_jid, count) VALUES (?, ?, ?)')
            .run(chatJid, userJid, count);
    }
    /** Добавить варн. Возвращает актуальное количество варнов пользователя. */
    add(chatJid, userJid, adminJid, reason) {
        return this.addTx(chatJid, userJid, adminJid, reason);
    }
    /** Снять один варн (не ниже нуля). Возвращает актуальное количество. */
    remove(chatJid, userJid) {
        return this.removeTx(chatJid, userJid);
    }
    get(chatJid, userJid) {
        const stmt = this.db.prepare('SELECT count FROM warns WHERE chat_jid = ? AND user_jid = ?');
        let total = 0;
        for (const jid of this.aliases(userJid)) {
            total += stmt.get(chatJid, jid)?.count ?? 0;
        }
        return total;
    }
    /** Полный сброс счётчика (после кика или вручную). Журнал сохраняется. */
    reset(chatJid, userJid) {
        this.resetTx(chatJid, userJid);
    }
    /** Все нарушители чата с ненулевым счётчиком (для панели): один человек — одна строка. */
    listByChat(chatJid) {
        const rows = this.db
            .prepare(`SELECT user_jid AS userJid, count, updated_at AS updatedAt
         FROM warns WHERE chat_jid = ? AND count > 0
         ORDER BY updated_at DESC, user_jid ASC`)
            .all(chatJid);
        const byJid = new Map();
        const out = [];
        for (const row of rows) {
            const aliases = this.aliases(row.userJid);
            const known = aliases.map((jid) => byJid.get(jid)).find((r) => r !== undefined);
            if (known)
                known.count += row.count;
            else
                out.push(row);
            byJid.set(row.userJid, known ?? row);
        }
        return out.sort((a, b) => b.count - a.count || (a.userJid < b.userJid ? -1 : 1));
    }
    history(chatJid, userJid, limit = 10) {
        const jids = this.aliases(userJid);
        return this.db
            .prepare(`SELECT id, admin_jid AS adminJid, reason, created_at AS createdAt
         FROM warn_log
         WHERE chat_jid = ? AND user_jid IN (${jids.map(() => '?').join(', ')})
         ORDER BY id DESC
         LIMIT ?`)
            .all(chatJid, ...jids, limit);
    }
}
//# sourceMappingURL=warns.js.map