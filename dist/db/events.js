/**
 * Простая шина событий «новая запись в журнале модерации».
 * Нужна веб-панели для живого лога (SSE): репозиторий пишет в SQLite
 * и одновременно публикует событие подписчикам.
 */
export class EventBus {
    handlers = new Set();
    on(handler) {
        this.handlers.add(handler);
        return () => this.handlers.delete(handler);
    }
    emit(event) {
        for (const h of this.handlers) {
            try {
                h(event);
            }
            catch {
                /* подписчик не должен ломать остальных */
            }
        }
    }
    get size() {
        return this.handlers.size;
    }
}
//# sourceMappingURL=events.js.map