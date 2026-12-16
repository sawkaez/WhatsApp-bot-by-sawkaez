/**
 * Простая шина событий «новая запись в журнале модерации».
 * Нужна веб-панели для живого лога (SSE): репозиторий пишет в SQLite
 * и одновременно публикует событие подписчикам.
 */

export interface AdminLogEvent {
  id: number;
  chatJid: string;
  userJid: string;
  kind: string;
  detail: string;
  createdAt: number;
}

export type AdminLogHandler = (event: AdminLogEvent) => void;

export class EventBus {
  private readonly handlers = new Set<AdminLogHandler>();

  on(handler: AdminLogHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  emit(event: AdminLogEvent): void {
    for (const h of this.handlers) {
      try {
        h(event);
      } catch {
        /* подписчик не должен ломать остальных */
      }
    }
  }

  get size(): number {
    return this.handlers.size;
  }
}
