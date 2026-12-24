import { isDue } from './schedule.js';
/**
 * Движок объявлений: мгновенная отправка и планировщик регулярных.
 * Чистый от UI: возвращает результат, а не печатает его.
 */
export class AnnouncementEngine {
    deps;
    timer = null;
    ticking = false;
    /** Объявления, отправка которых идёт прямо сейчас: планировщик их не трогает. */
    inFlight = new Set();
    constructor(deps) {
        this.deps = deps;
    }
    now() {
        return this.deps.now ? this.deps.now() : new Date();
    }
    isReady() {
        return this.deps.isReady?.() ?? true;
    }
    /** Целевые группы объявления: 'all' → все известные. */
    resolveTargets(row) {
        if (row.targetJids === 'all') {
            const known = this.deps.knownGroups?.() ?? this.deps.repos.chats.listKnown().map((c) => c.jid);
            return known;
        }
        return row.targetJids;
    }
    /** Текст + упоминания для одной группы. */
    async buildPayload(row, chatJid) {
        const text = row.title ? `📣 *${row.title}*\n\n${row.content}` : `📣 ${row.content}`;
        if (!row.mentionAll)
            return { text };
        try {
            const participants = await this.deps.gateway.getParticipants(chatJid);
            // Упоминания подставляются скрыто (без @в тексте), чтобы не засорять сообщение.
            return { text, mentions: participants };
        }
        catch (err) {
            this.deps.logger.warn({ err, chat: chatJid }, 'mention_all: не удалось получить участников — шлём без упоминаний');
            return { text };
        }
    }
    /** Отправить объявление по всем целевым группам. Не бросает: ошибки собираются в результат. */
    async send(row) {
        this.inFlight.add(row.id);
        try {
            return await this.sendToTargets(row);
        }
        finally {
            this.inFlight.delete(row.id);
        }
    }
    async sendToTargets(row) {
        const targets = this.resolveTargets(row);
        const result = { sent: 0, failed: [] };
        for (const chatJid of targets) {
            try {
                const { text, mentions } = await this.buildPayload(row, chatJid);
                const messageId = await this.deps.gateway.sendText(chatJid, text, mentions);
                if (row.pinMessage && messageId && this.deps.gateway.pinMessage) {
                    try {
                        await this.deps.gateway.pinMessage(chatJid, messageId);
                    }
                    catch (err) {
                        // Нет прав админа или API недоступно — объявление уже отправлено, pin пропускаем.
                        this.deps.logger.warn({ err, chat: chatJid }, 'pin failed (bot not admin?)');
                    }
                }
                result.sent++;
                this.deps.repos.adminLog.add(chatJid, '', 'announce', row.title || row.content.slice(0, 60));
            }
            catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                this.deps.logger.error({ err, chat: chatJid, announcement: row.id }, 'announcement send failed');
                result.failed.push({ chatJid, error: msg });
            }
        }
        this.deps.repos.announcements.markSent(row.id, Math.floor(this.now().getTime() / 1000));
        return result;
    }
    /** Создать и (для разового) сразу отправить. Возвращает id и результат отправки. */
    async createAndMaybeSend(input) {
        const id = this.deps.repos.announcements.create(input, Math.floor(this.now().getTime() / 1000));
        if (input.schedule)
            return { id, result: null }; // регулярное — отправит планировщик
        if (!this.isReady())
            return { id, result: null }; // останется pending — уйдёт после подключения
        const row = this.deps.repos.announcements.get(id);
        if (!row)
            return { id, result: null };
        const result = await this.send(row);
        return { id, result };
    }
    /* ---------- Планировщик регулярных ---------- */
    start() {
        if (this.timer)
            return;
        const intervalMs = this.deps.intervalMs ?? 60_000;
        this.timer = setInterval(() => {
            void this.tick().catch((err) => this.deps.logger.error({ err }, 'announcement tick failed'));
        }, intervalMs);
        this.timer.unref?.();
        void this.tick().catch((err) => this.deps.logger.error({ err }, 'announcement tick failed'));
    }
    /** Отправить разовые объявления со статусом 'pending' (созданные, пока бот был офлайн). */
    async flushPending() {
        for (const row of this.deps.repos.announcements.list()) {
            if (row.status !== 'pending' || row.schedule !== null)
                continue;
            if (!this.isReady())
                return;
            const fresh = this.reload(row.id);
            if (fresh?.status !== 'pending')
                continue;
            this.deps.logger.info({ id: row.id }, 'sending pending announcement');
            await this.send(fresh);
        }
    }
    stop() {
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }
    /** Актуальная запись; null, если её удалили или она уже отправляется. */
    reload(id) {
        return this.inFlight.has(id) ? null : this.deps.repos.announcements.get(id);
    }
    /** Отправить отложенные разовые и «созревшие» регулярные объявления. */
    async tick() {
        // Рассылка по многим группам может идти дольше интервала — не запускаем вторую поверх.
        if (this.ticking || !this.isReady())
            return;
        this.ticking = true;
        try {
            await this.flushPending();
            for (const { id } of this.deps.repos.announcements.listScheduled()) {
                if (!this.isReady())
                    return;
                const row = this.reload(id); // за время рассылки запись могли отправить, остановить или удалить
                if (!row?.schedule || row.status !== 'active')
                    continue;
                if (!isDue(row.schedule, this.now(), Math.max(row.lastSentAt ?? 0, row.createdAt)))
                    continue;
                this.deps.logger.info({ id: row.id, schedule: row.schedule }, 'scheduled announcement due');
                await this.send(row);
            }
        }
        finally {
            this.ticking = false;
        }
    }
}
//# sourceMappingURL=engine.js.map