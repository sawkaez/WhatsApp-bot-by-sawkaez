const FAILURE_BACKOFF_MS = 30_000;
/**
 * Разделяемый TTL-кэш метаданных групп (groupMetadata).
 *
 * Используется в двух местах:
 *  - наш слой ролей (BaileysChatRoles) — чтобы не дёргать сервер на каждое сообщение;
 *  - конфиг сокета Baileys (cachedGroupMetadata) — библиотека сама запрашивает
 *    метаданные при обработке групповых сообщений, и без кэша каждый такой запрос
 *    идёт в сеть (рекомендация из документации v7 для групповых ботов).
 */
export class GroupMetadataCache {
    ttlMs;
    now;
    maxStaleMs;
    map = new Map();
    failures = new Map();
    constructor(ttlMs = 5 * 60_000, now = () => Date.now(), 
    /** Максимальный возраст протухшей записи для фолбэка при сбое сети.
     *  Без ограничения разжалованный админ сохранял бы доступ при длительном сбое. */
    maxStaleMs = 30 * 60_000) {
        this.ttlMs = ttlMs;
        this.now = now;
        this.maxStaleMs = maxStaleMs;
    }
    /** Свежая запись (в пределах TTL) или undefined. */
    getFresh(jid) {
        const e = this.map.get(jid);
        if (!e)
            return undefined;
        return this.now() - e.at < this.ttlMs ? e.meta : undefined;
    }
    /** Протухшая, но не древнее maxStaleMs запись (фолбэк при ошибке сети) или undefined. */
    getStale(jid) {
        const e = this.map.get(jid);
        if (!e)
            return undefined;
        return this.now() - e.at < this.maxStaleMs ? e.meta : undefined;
    }
    /** Запрос метаданных не удался: какое-то время не повторяем, чтобы не долбить API. */
    noteFailure(jid) {
        this.failures.set(jid, this.now());
    }
    recentlyFailed(jid) {
        const at = this.failures.get(jid);
        return at !== undefined && this.now() - at < FAILURE_BACKOFF_MS;
    }
    set(jid, meta) {
        this.failures.delete(jid);
        this.map.set(jid, { at: this.now(), meta });
    }
    invalidate(jid) {
        if (jid === undefined) {
            this.map.clear();
            this.failures.clear();
        }
        else {
            this.map.delete(jid);
            this.failures.delete(jid);
        }
    }
    get size() {
        return this.map.size;
    }
}
//# sourceMappingURL=metadataCache.js.map