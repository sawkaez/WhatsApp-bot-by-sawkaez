/**
 * Кулдаун по ключу: «не чаще, чем раз в windowMs».
 * Используется для троттлинга уведомлений в чат. Хранение в памяти.
 */
export class Cooldown {
  private readonly last = new Map<string, number>();

  constructor(private readonly windowMs: number) {}

  /** true, если с прошлого срабатывания по ключу прошло не меньше окна. */
  ready(key: string, now: number): boolean {
    const prev = this.last.get(key);
    if (prev !== undefined && now - prev < this.windowMs) return false;
    this.last.set(key, now);
    return true;
  }

  reset(key: string): void {
    this.last.delete(key);
  }
}
