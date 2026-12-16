/**
 * Небольшой кэш недавних сообщений (FIFO, связный список).
 * Двойная задача:
 *  1. getMessage для Baileys v7.2+: при retry-запросах и как fallback
 *     message-secret библиотека спрашивает у нас исходное сообщение по ключу.
 *  2. Дедупликация messages.upsert по id: один и тот же message id в группе
 *     может прийти повторно (ретрансляция) — модерировать его дважды нельзя.
 * Без импорта типов Baileys: сообщения хранятся как unknown.
 */
export class MessageCache {
    maxSize;
    map = new Map();
    order = [];
    constructor(maxSize = 512) {
        this.maxSize = maxSize;
    }
    cacheKey(chatJid, messageId) {
        return `${chatJid}|${messageId}`;
    }
    /** true, если сообщение с таким id уже видели (дубликат). */
    seen(chatJid, messageId) {
        return this.map.has(this.cacheKey(chatJid, messageId));
    }
    add(chatJid, messageId, key, msg) {
        const k = this.cacheKey(chatJid, messageId);
        if (this.map.has(k)) {
            this.map.set(k, { key, msg });
            return;
        }
        this.map.set(k, { key, msg });
        this.order.push(k);
        while (this.order.length > this.maxSize) {
            const oldest = this.order.shift();
            if (oldest !== undefined)
                this.map.delete(oldest);
        }
    }
    /** Для getMessage: вернуть сообщение по ключу, если оно ещё в кэше. */
    getByKey(key) {
        if (typeof key !== 'object' || key === null)
            return undefined;
        const k = key;
        const remoteJid = k.remoteJid;
        const id = k.id;
        if (typeof remoteJid !== 'string' || typeof id !== 'string')
            return undefined;
        return this.map.get(this.cacheKey(remoteJid, id))?.msg;
    }
    get size() {
        return this.map.size;
    }
}
//# sourceMappingURL=messageCache.js.map