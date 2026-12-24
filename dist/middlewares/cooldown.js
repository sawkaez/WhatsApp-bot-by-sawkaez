/**
 * Кулдаун по ключу: «не чаще, чем раз в windowMs».
 * Используется для троттлинга уведомлений в чат. Хранение в памяти.
 */
export class Cooldown {
    windowMs;
    sweepSize;
    last = new Map();
    constructor(windowMs, sweepSize = 1000) {
        this.windowMs = windowMs;
        this.sweepSize = sweepSize;
    }
    /** true, если с прошлого срабатывания по ключу прошло не меньше окна. */
    ready(key, now) {
        const prev = this.last.get(key);
        if (prev !== undefined && now - prev < this.windowMs)
            return false;
        this.last.set(key, now);
        if (this.last.size > this.sweepSize)
            this.sweep(now);
        return true;
    }
    get size() {
        return this.last.size;
    }
    /** Истёкшие ключи больше ни на что не влияют — выбрасываем, чтобы карта не росла вечно. */
    sweep(now) {
        for (const [key, at] of this.last) {
            if (now - at >= this.windowMs)
                this.last.delete(key);
        }
    }
    reset(key) {
        this.last.delete(key);
    }
}
//# sourceMappingURL=cooldown.js.map