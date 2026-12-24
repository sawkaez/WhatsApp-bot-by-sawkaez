/**
 * Планировщик мьютов групп. Сами мьюты лежат в SQLite, поэтому переживают
 * перезапуск: при старте checkOnce() сразу снимет всё просроченное.
 */
export class MuteScheduler {
    deps;
    timer = null;
    constructor(deps) {
        this.deps = deps;
    }
    now() {
        return this.deps.now ? this.deps.now() : Date.now();
    }
    start() {
        if (this.timer)
            return;
        const intervalMs = this.deps.intervalMs ?? 30_000;
        this.timer = setInterval(() => {
            void this.checkOnce().catch((err) => {
                this.deps.logger.error({ err }, 'mute scheduler tick failed');
            });
        }, intervalMs);
        this.timer.unref?.();
        void this.checkOnce().catch((err) => {
            this.deps.logger.error({ err }, 'initial mute sweep failed');
        });
    }
    stop() {
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }
    /** Снять все мьюты, срок которых истёк. */
    async checkOnce() {
        const now = this.now();
        for (const mute of this.deps.mutes.listExpired(now)) {
            try {
                await this.deps.gateway.setAnnouncement(mute.chatJid, false);
                this.deps.mutes.clear(mute.chatJid);
                this.deps.logger.info({ chat: mute.chatJid }, 'mute expired, chat reopened');
                this.deps.adminLog?.add(mute.chatJid, '', 'unmute', 'по таймеру');
            }
            catch (err) {
                // Постоянный отказ (бот кикнут / нет прав) — очищаем, чтобы не долбить вечно.
                // Транзиентная ошибка (сеть, БД, таймаут) — запись ОСТАВЛЯЕМ, снимем на следующем тике.
                if (this.isPermanentUnmuteError(err)) {
                    this.deps.logger.warn({ err, chat: mute.chatJid }, 'unmute rejected permanently — dropping mute record');
                    this.deps.mutes.clear(mute.chatJid);
                }
                else {
                    this.deps.logger.warn({ err, chat: mute.chatJid }, 'transient unmute failure — will retry next tick');
                }
                continue;
            }
            // Чат уже открыт: сбой уведомления не повод открывать его повторно.
            try {
                await this.deps.sendText?.(mute.chatJid, '🔊 Время вышло — чат снова открыт для всех.');
            }
            catch (err) {
                this.deps.logger.warn({ err, chat: mute.chatJid }, 'failed to send unmute notice');
            }
        }
    }
    /**
     * Эвристика «бессмысленно повторять». Boom от Baileys кладёт числовой код
     * WhatsApp в err.data (сообщение может быть просто «Unknown error»),
     * поэтому смотрим и туда, и в текст.
     */
    isPermanentUnmuteError(err) {
        const e = err;
        const code = typeof e?.data === 'number'
            ? e.data
            : typeof e?.output?.statusCode === 'number'
                ? e.output.statusCode
                : undefined;
        // 428 (connectionClosed) сюда НЕ входит: это обрыв связи, а не отказ. Иначе мьют,
        // истёкший пока бот офлайн, терялся бы и чат оставался закрытым навсегда.
        if (code !== undefined && [401, 403, 404].includes(code))
            return true;
        const msg = e?.message ?? String(err);
        return /forbidden|not-authorized|401|403|404|item-not-found|not found/i.test(msg);
    }
    /** Закрыть чат на N минут. Возвращает unix-ms окончания. Бросает, если WhatsApp отказал. */
    async mute(chatJid, minutes) {
        const until = this.now() + minutes * 60_000;
        await this.deps.gateway.setAnnouncement(chatJid, true); // сначала действие, потом запись
        this.deps.mutes.set(chatJid, until);
        this.deps.adminLog?.add(chatJid, '', 'mute', `${minutes} мин`);
        this.deps.logger.info({ chat: chatJid, minutes, until }, 'chat muted');
        return until;
    }
    /** Открыть чат немедленно. */
    async unmute(chatJid) {
        await this.deps.gateway.setAnnouncement(chatJid, false);
        this.deps.mutes.clear(chatJid);
        this.deps.adminLog?.add(chatJid, '', 'unmute', 'вручную');
        this.deps.logger.info({ chat: chatJid }, 'chat unmuted');
    }
}
//# sourceMappingURL=muteScheduler.js.map