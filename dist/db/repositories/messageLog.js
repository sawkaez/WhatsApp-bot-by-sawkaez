/** WhatsApp разрешает удалять сообщения у всех примерно 60 часов — дольше ключи не нужны. */
export const MESSAGE_LOG_TTL_MS = 60 * 3_600_000;
/**
 * Ключи недавних сообщений для очистки чата: удалить можно только то, чей ключ известен.
 * Сам текст сообщений не хранится.
 */
export class MessageLogRepo {
    db;
    constructor(db) {
        this.db = db;
    }
    add(m, now = Date.now()) {
        this.db.prepare('DELETE FROM message_log WHERE sent_at < ?').run(now - MESSAGE_LOG_TTL_MS);
        if (m.sentAt < now - MESSAGE_LOG_TTL_MS)
            return;
        this.db
            .prepare(`INSERT OR IGNORE INTO message_log (chat_jid, message_id, sender_jid, from_me, raw_key, sent_at)
         VALUES (?, ?, ?, ?, ?, ?)`)
            .run(m.chatJid, m.messageId, m.senderJid, m.fromMe ? 1 : 0, m.rawKey === undefined ? null : JSON.stringify(m.rawKey), m.sentAt);
    }
    remove(chatJid, messageId) {
        this.db.prepare('DELETE FROM message_log WHERE chat_jid = ? AND message_id = ?').run(chatJid, messageId);
    }
    /** Последние сообщения чата, новые первыми. */
    latest(chatJid, limit, now = Date.now()) {
        const rows = this.db
            .prepare(`SELECT * FROM message_log WHERE chat_jid = ? AND sent_at >= ?
         ORDER BY sent_at DESC, rowid DESC LIMIT ?`)
            .all(chatJid, now - MESSAGE_LOG_TTL_MS, limit);
        return rows.map((r) => ({
            chatJid: r.chat_jid,
            messageId: r.message_id,
            senderJid: r.sender_jid,
            fromMe: r.from_me === 1,
            rawKey: r.raw_key === null ? undefined : JSON.parse(r.raw_key),
            sentAt: r.sent_at,
        }));
    }
}
//# sourceMappingURL=messageLog.js.map