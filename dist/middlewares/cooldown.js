/**
 * Кулдаун по ключу: «не чаще, чем раз в windowMs».
 * Используется для троттлинга уведомлений в чат. Хранение в памяти.
 */
export class Cooldown {
    windowMs;
    last = new Map();
    constructor(windowMs) {
        this.windowMs = windowMs;
    }
    /** true, если с прошлого срабатывания по ключу прошло не меньше окна. */
    ready(key, now) {
        const prev = this.last.get(key);
        if (prev !== undefined && now - prev < this.windowMs)
            return false;
        this.last.set(key, now);
        return true;
    }
    reset(key) {
        this.last.delete(key);
    }
}
//# sourceMappingURL=cooldown.js.map