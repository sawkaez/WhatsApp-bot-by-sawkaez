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
  private readonly map = new Map<string, { key: unknown; msg: unknown }>();
  private order: string[] = [];

  constructor(private readonly maxSize = 512) {}

  private cacheKey(chatJid: string, messageId: string): string {
    return `${chatJid}|${messageId}`;
  }

  /** true, если сообщение с таким id уже видели (дубликат). */
  seen(chatJid: string, messageId: string): boolean {
    return this.map.has(this.cacheKey(chatJid, messageId));
  }

  add(chatJid: string, messageId: string, key: unknown, msg: unknown): void {
    const k = this.cacheKey(chatJid, messageId);
    if (this.map.has(k)) {
      this.map.set(k, { key, msg });
      return;
    }
    this.map.set(k, { key, msg });
    this.order.push(k);
    while (this.order.length > this.maxSize) {
      const oldest = this.order.shift();
      if (oldest !== undefined) this.map.delete(oldest);
    }
  }

  /** Для getMessage: вернуть сообщение по ключу, если оно ещё в кэше. */
  getByKey(key: unknown): unknown | undefined {
    if (typeof key !== 'object' || key === null) return undefined;
    const k = key as Record<string, unknown>;
    const remoteJid = k.remoteJid;
    const id = k.id;
    if (typeof remoteJid !== 'string' || typeof id !== 'string') return undefined;
    return this.map.get(this.cacheKey(remoteJid, id))?.msg;
  }

  get size(): number {
    return this.map.size;
  }
}
