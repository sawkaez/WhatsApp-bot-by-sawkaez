/**
 * Кулдаун по ключу: «не чаще, чем раз в windowMs».
 * Используется для троттлинга уведомлений в чат. Хранение в памяти.
 */
export class Cooldown {
  private readonly last = new Map<string, number>();

  constructor(
    private readonly windowMs: number,
    private readonly sweepSize = 1000,
  ) {}

  /** true, если с прошлого срабатывания по ключу прошло не меньше окна. */
  ready(key: string, now: number): boolean {
    const prev = this.last.get(key);
    if (prev !== undefined && now - prev < this.windowMs) return false;
    this.last.set(key, now);
    if (this.last.size > this.sweepSize) this.sweep(now);
    return true;
  }

  get size(): number {
    return this.last.size;
  }

  /** Истёкшие ключи больше ни на что не влияют — выбрасываем, чтобы карта не росла вечно. */
  private sweep(now: number): void {
    for (const [key, at] of this.last) {
      if (now - at >= this.windowMs) this.last.delete(key);
    }
  }

  reset(key: string): void {
    this.last.delete(key);
  }
}
