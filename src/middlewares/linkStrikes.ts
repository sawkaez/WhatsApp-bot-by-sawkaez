/**
 * Счётчик нарушений анти-ссылок: «за повтор — варн».
 * Страйки живут в скользящем окне (по умолчанию 10 минут): давние нарушения
 * не должны догонять пользователя варном спустя дни. Хранение в памяти.
 */
export class LinkStrikes {
  private readonly buckets = new Map<string, number[]>();
  private lastSweep = 0;

  constructor(
    private readonly windowMs = 10 * 60 * 1000,
    private readonly sweepIntervalMs = 5 * 60 * 1000,
  ) {}

  /** Записывает нарушение и возвращает число страйков внутри окна (включая текущий). */
  record(key: string, now: number): number {
    let arr = this.buckets.get(key);
    if (!arr) {
      arr = [];
      this.buckets.set(key, arr);
    }
    // Кламп регрессии таймстемпов — как в FloodLimiter.
    const last = arr.length > 0 ? arr[arr.length - 1]! : now;
    if (now < last) now = last;
    const cutoff = now - this.windowMs;
    let start = 0;
    while (start < arr.length && arr[start]! <= cutoff) start++;
    if (start > 0) arr.splice(0, start);
    arr.push(now);
    this.maybeSweep(now);
    return arr.length;
  }

  /** Сброс после выдачи варна — цикл «страйк → варн» начинается заново. */
  reset(key: string): void {
    this.buckets.delete(key);
  }

  get size(): number {
    return this.buckets.size;
  }

  private maybeSweep(now: number): void {
    if (now - this.lastSweep < this.sweepIntervalMs) return;
    this.lastSweep = now;
    const cutoff = now - this.windowMs;
    for (const [key, arr] of this.buckets) {
      const fresh = arr.filter((t) => t > cutoff);
      if (fresh.length === 0) this.buckets.delete(key);
      else if (fresh.length !== arr.length) this.buckets.set(key, fresh);
    }
  }
}
