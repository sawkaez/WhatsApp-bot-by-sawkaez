/**
 * Счётчик нарушений анти-ссылок: «за повтор — варн».
 * Страйки живут в скользящем окне (по умолчанию 10 минут): давние нарушения
 * не должны догонять пользователя варном спустя дни. Хранение в памяти.
 */
export class LinkStrikes {
    windowMs;
    sweepIntervalMs;
    buckets = new Map();
    lastSweep = 0;
    constructor(windowMs = 10 * 60 * 1000, sweepIntervalMs = 5 * 60 * 1000) {
        this.windowMs = windowMs;
        this.sweepIntervalMs = sweepIntervalMs;
    }
    /** Записывает нарушение и возвращает число страйков внутри окна (включая текущий). */
    record(key, now) {
        let arr = this.buckets.get(key);
        if (!arr) {
            arr = [];
            this.buckets.set(key, arr);
        }
        // Кламп регрессии таймстемпов — как в FloodLimiter.
        const last = arr.length > 0 ? arr[arr.length - 1] : now;
        if (now < last)
            now = last;
        const cutoff = now - this.windowMs;
        let start = 0;
        while (start < arr.length && arr[start] <= cutoff)
            start++;
        if (start > 0)
            arr.splice(0, start);
        arr.push(now);
        this.maybeSweep(now);
        return arr.length;
    }
    /** Сброс после выдачи варна — цикл «страйк → варн» начинается заново. */
    reset(key) {
        this.buckets.delete(key);
    }
    get size() {
        return this.buckets.size;
    }
    maybeSweep(now) {
        if (now - this.lastSweep < this.sweepIntervalMs)
            return;
        this.lastSweep = now;
        const cutoff = now - this.windowMs;
        for (const [key, arr] of this.buckets) {
            const fresh = arr.filter((t) => t > cutoff);
            if (fresh.length === 0)
                this.buckets.delete(key);
            else if (fresh.length !== arr.length)
                this.buckets.set(key, fresh);
        }
    }
}
//# sourceMappingURL=linkStrikes.js.map