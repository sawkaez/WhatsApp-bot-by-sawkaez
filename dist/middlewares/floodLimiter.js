/**
 * Скользящее окно для флуд-контроля. Только учёт таймстемпов —
 * решение о наказании принимает middleware анти-спама.
 * Хранение в памяти: окна короткие, персистентность не нужна.
 */
export class FloodLimiter {
    windowMs;
    sweepIntervalMs;
    buckets = new Map();
    lastSweep = 0;
    /**
     * @param windowMs ширина окна
     * @param sweepIntervalMs как часто вычищать протухшие ключи (защита от утечки памяти)
     */
    constructor(windowMs, sweepIntervalMs = 30_000) {
        this.windowMs = windowMs;
        this.sweepIntervalMs = sweepIntervalMs;
    }
    /**
     * Записывает сообщение и возвращает, сколько сообщений от этого ключа
     * сейчас внутри окна (включая текущее). Нарушение — когда результат > лимита.
     * Таймстемпы клампятся к последнему известному по ключу: регрессия
     * (переупорядоченная доставка WhatsApp) не должна схлопывать окно.
     */
    record(key, now) {
        let arr = this.buckets.get(key);
        if (!arr) {
            arr = [];
            this.buckets.set(key, arr);
        }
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
    /** Сброс после наказания — иначе каждое следующее сообщение снова триггерит. */
    reset(key) {
        this.buckets.delete(key);
    }
    /** Количество отслеживаемых ключей (для тестов и диагностики). */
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
//# sourceMappingURL=floodLimiter.js.map