/**
 * Разделяемое состояние подключения бота для веб-панели.
 * Пишется из обработчиков сокета (socket.ts), читается панелью (web/server.ts).
 * Чистый in-memory класс — легко тестировать.
 */
export class BotStatus {
    now;
    state = 'connecting';
    qr = null;
    user = null;
    since = Date.now();
    lastError = null;
    constructor(now = () => Date.now()) {
        this.now = now;
    }
    setConnecting() {
        this.state = 'connecting';
        this.since = this.now();
    }
    setQr(qr) {
        this.qr = qr;
        this.state = 'connecting';
        this.since = this.now();
    }
    setOnline(user) {
        this.state = 'online';
        this.qr = null; // QR больше не нужен
        this.user = user
            ? {
                id: typeof user.id === 'string' ? user.id : undefined,
                lid: typeof user.lid === 'string' ? user.lid : undefined,
                name: typeof user.name === 'string' ? user.name : undefined,
            }
            : null;
        this.since = this.now();
        this.lastError = null;
    }
    setOffline(error) {
        this.state = 'offline';
        this.qr = null; // мёртвый QR не должен висеть в панели после неудачной привязки
        this.since = this.now();
        this.lastError = error ?? null;
    }
    snapshot() {
        return {
            state: this.state,
            qr: this.qr,
            user: this.user,
            since: this.since,
            lastError: this.lastError,
        };
    }
}
//# sourceMappingURL=status.js.map