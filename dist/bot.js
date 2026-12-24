import { isJidGroup } from '@whiskeysockets/baileys';
import { AnnouncementEngine } from './announcements/engine.js';
import { CommandRouter } from './commands/index.js';
import { FaqHandler } from './handlers/faq.js';
import { ChatCleaner } from './handlers/chatCleaner.js';
import { GreetingsHandler } from './handlers/greetings.js';
import { ModerationHandler } from './handlers/moderation.js';
import { WarnService } from './handlers/warnService.js';
import { FloodLimiter } from './middlewares/floodLimiter.js';
import { LinkStrikes } from './middlewares/linkStrikes.js';
import { MuteScheduler } from './middlewares/muteScheduler.js';
import { BaileysGateway } from './wa/adapter.js';
import { extractPollText, extractText, isChatContent, isEditEnvelope, revokedMessageId } from './wa/extract.js';
import { BaileysIdentity } from './wa/identity.js';
import { BaileysChatRoles } from './wa/roles.js';
/** Время жизни «страйка» анти-ссылок: повторная ссылка в течение 10 минут → варн. */
const LINK_STRIKE_WINDOW_MS = 10 * 60 * 1000;
/**
 * Собирает все компоненты и подписывает их на события Baileys.
 * Единственное место, где WAMessage превращается в InboundMessage.
 */
export class ModerationBot {
    deps;
    /** Шлюз действий в группах — публичный: им пользуется и веб-панель (кик и пр.). */
    gateway;
    /** Захват названия группы не чаще раза в 5 минут на чат (антилавина при массовых входах). */
    subjectCaptureAt = new Map();
    /** Движок рассылок — публичный: панель шлёт объявления через него. */
    announcements;
    cleaner;
    identity;
    roles;
    warns;
    mutes;
    moderation;
    router;
    greetings;
    faq;
    online = false;
    constructor(deps) {
        this.deps = deps;
        const { sock, repos, config, logger, metadataCache } = deps;
        this.gateway = new BaileysGateway(sock, logger, repos.messageLog);
        this.cleaner = new ChatCleaner({ repos, gateway: this.gateway, logger });
        // sock.user в v7 — live-геттер над creds.me: при свежей привязке он
        // появляется только после сканирования QR, поэтому передаём геттер,
        // а не снапшот — иначе бот навсегда остался бы «без лица».
        this.identity = new BaileysIdentity(() => sock.user, repos.lidMappings);
        this.roles = new BaileysChatRoles({
            // Просим через кэш сокета: одно место кэширования, одна точка инвалидации.
            fetchMetadata: async (chatJid) => {
                const cached = deps.metadataCache.getFresh(chatJid);
                if (cached !== undefined)
                    return cached;
                const meta = await sock.groupMetadata(chatJid);
                deps.metadataCache.set(chatJid, meta);
                return meta;
            },
            identity: this.identity,
            logger,
            cache: metadataCache,
            lidMappings: repos.lidMappings,
        });
        this.warns = new WarnService({ repos, gateway: this.gateway, config, logger });
        this.mutes = new MuteScheduler({
            mutes: repos.mutes,
            gateway: this.gateway,
            logger,
            sendText: (chatJid, text) => this.gateway.sendText(chatJid, text),
            adminLog: repos.adminLog,
        });
        this.moderation = new ModerationHandler({
            repos,
            gateway: this.gateway,
            config,
            logger,
            linkStrikes: new LinkStrikes(LINK_STRIKE_WINDOW_MS),
            floodLimiter: new FloodLimiter(config.spamWindowSeconds * 1000),
            warns: this.warns,
        });
        // faq и announcements создаются ДО роутера — он требует их в deps.
        this.faq = new FaqHandler({ repos, gateway: this.gateway, config, logger });
        this.announcements = new AnnouncementEngine({
            repos,
            gateway: this.gateway,
            logger,
            isReady: () => this.online,
        });
        this.router = new CommandRouter({
            repos,
            gateway: this.gateway,
            roles: this.roles,
            identity: this.identity,
            config,
            warns: this.warns,
            mutes: this.mutes,
            announcements: this.announcements,
            cleaner: this.cleaner,
            faq: this.faq,
            logger,
        });
        this.greetings = new GreetingsHandler({
            repos,
            gateway: this.gateway,
            identity: this.identity,
            logger,
        });
    }
    start() {
        const { sock, logger } = this.deps;
        sock.ev.on('messages.upsert', ({ messages, type }) => {
            for (const msg of messages)
                this.logForClear(msg);
            // 'append' — подгрузка истории, её не модерируем (дополнительно к shouldSyncHistoryMessage).
            if (type !== 'notify')
                return;
            for (const msg of messages) {
                this.handleMessage(msg).catch((err) => {
                    logger.error({ err, messageId: msg.key.id }, 'message handling failed');
                });
            }
        });
        // Правки приходят отдельным событием с ключом исходного сообщения. Без проверки
        // фильтры обходились бы так: отправить безобидный текст и вписать ссылку правкой.
        sock.ev.on('messages.update', (updates) => {
            for (const { key, update } of updates) {
                if (!update.message?.editedMessage)
                    continue;
                this.handleEdit({ ...update, key }).catch((err) => {
                    logger.error({ err, messageId: key.id }, 'edit handling failed');
                });
            }
        });
        sock.ev.on('connection.update', ({ connection }) => {
            if (connection === undefined)
                return;
            this.online = connection === 'open';
            if (this.online) {
                this.announcements.tick().catch((err) => logger.error({ err }, 'announcement tick failed'));
            }
        });
        sock.ev.on('group-participants.update', ({ id, participants, action }) => {
            // Состав менялся при любом действии — кэш метаданных невалиден.
            this.roles.invalidate(id);
            // Сохраняем название группы для панели (ленивый захват, не чаще раза в 5 мин).
            const lastCapture = this.subjectCaptureAt.get(id) ?? 0;
            if (Date.now() - lastCapture > 5 * 60_000) {
                this.subjectCaptureAt.set(id, Date.now());
                sock.groupMetadata(id)
                    .then((meta) => {
                    this.deps.metadataCache.set(id, meta);
                    if (meta.subject)
                        this.deps.repos.chats.setSubject(id, meta.subject);
                })
                    .catch(() => undefined);
            }
            // Пары id↔phoneNumber из события складываем в LID-резолвер.
            for (const p of participants) {
                const lid = p.id?.endsWith('@lid') ? p.id : p.lid;
                const pn = p.id?.endsWith('@lid') ? p.phoneNumber : p.id?.endsWith('@s.whatsapp.net') ? p.id : p.phoneNumber;
                if (lid && pn)
                    this.deps.repos.lidMappings.upsert(lid, pn);
            }
            if (action !== 'add')
                return;
            // Защитное чтение: payload JSON.parse'ится из stub и может нести id в другой форме.
            const joined = participants
                .map((p) => p.id ?? p.phoneNumber ?? p.lid)
                .filter((j) => typeof j === 'string' && j !== '');
            this.greetings.handleJoins(id, joined).catch((err) => {
                logger.error({ err, chat: id }, 'welcome handling failed');
            });
        });
        // Изменения настроек/состава, о которых сервер сообщает отдельно.
        sock.ev.on('groups.update', (updates) => {
            for (const u of updates)
                if (u.id)
                    this.roles.invalidate(u.id);
        });
        sock.ev.on('groups.upsert', (metas) => {
            for (const m of metas)
                this.deps.metadataCache.set(m.id, m);
        });
        // LID-маппинги: единичные обновления и пачки из истории.
        sock.ev.on('lid-mapping.update', (m) => {
            if (m?.lid && m?.pn)
                this.deps.repos.lidMappings.upsert(m.lid, m.pn);
        });
        sock.ev.on('messaging-history.set', ({ lidPnMappings }) => {
            if (!lidPnMappings)
                return;
            for (const m of lidPnMappings) {
                if (m?.lid && m?.pn)
                    this.deps.repos.lidMappings.upsert(m.lid, m.pn);
            }
        });
        this.mutes.start();
        this.announcements.start();
        logger.info('обработчики событий запущены');
    }
    stop() {
        this.mutes.stop();
        this.announcements.stop();
    }
    /** Запомнить ключ сообщения, чтобы его можно было удалить при очистке чата. */
    logForClear(msg) {
        const { remoteJid: chatJid, id: messageId } = msg.key;
        if (!chatJid || !isJidGroup(chatJid) || !messageId || !msg.message)
            return;
        const { messageLog } = this.deps.repos;
        const deletedId = revokedMessageId(msg);
        if (deletedId !== null)
            messageLog.remove(chatJid, deletedId);
        if (!isChatContent(msg))
            return;
        messageLog.add({
            chatJid,
            messageId,
            senderJid: msg.key.participant ?? '',
            fromMe: msg.key.fromMe === true,
            rawKey: msg.key,
            sentAt: messageTimestampMs(msg),
        });
    }
    async handleMessage(msg) {
        const chatJid = msg.key.remoteJid;
        if (!chatJid || !isJidGroup(chatJid))
            return; // только группы
        if (msg.key.fromMe)
            return; // свои сообщения не обрабатываем
        const messageId = msg.key.id;
        if (!messageId)
            return;
        // Нерасшифрованная заглушка: само сообщение придёт позже с ТЕМ ЖЕ id, и отметка
        // «уже видели» пропустила бы его мимо модерации. Системные события тоже без текста.
        if (!msg.message)
            return;
        if (isEditEnvelope(msg))
            return; // см. messages.update
        // Ретрансляции WhatsApp могут доставить то же сообщение повторно —
        // модерировать дважды нельзя (двойные варны).
        if (this.deps.messageCache.seen(chatJid, messageId))
            return;
        this.deps.messageCache.add(chatJid, messageId, msg.key, msg.message ?? undefined);
        const inbound = toInbound(msg, chatJid, messageId);
        const info = await this.senderInfo(msg, inbound);
        // Опрос проверяем фильтрами, но командой или вопросом к FAQ он не бывает.
        const pollText = extractPollText(msg);
        if (pollText !== '') {
            await this.moderation.handle({ ...inbound, text: pollText }, info);
            return;
        }
        // Команды админов и владельца не модерируются (иначе «!allow example.com» удалялась бы).
        // Остальные проходят фильтры ДО выполнения: «!ping <ссылка>» — такая же ссылка.
        if (this.router.isCommand(inbound.text) && (info.isAdmin || this.router.isOwner(inbound.senderJid))) {
            await this.router.dispatch(inbound, true, msg);
            return;
        }
        if (await this.moderation.handle(inbound, info))
            return;
        if (await this.router.dispatch(inbound, true, msg))
            return;
        await this.faq.maybeAnswer(inbound);
    }
    /** Отредактированное сообщение: только фильтры, без команд и FAQ. */
    async handleEdit(msg) {
        const chatJid = msg.key.remoteJid;
        const messageId = msg.key.id;
        if (!chatJid || !isJidGroup(chatJid) || msg.key.fromMe || !messageId)
            return;
        const inbound = toInbound(msg, chatJid, messageId);
        if (inbound.text === '')
            inbound.text = extractPollText(msg);
        if (inbound.text === '')
            return;
        await this.moderation.handle(inbound, await this.senderInfo(msg, inbound));
    }
    async senderInfo(msg, inbound) {
        const [isAdmin, botIsAdmin] = await Promise.all([
            this.roles.isGroupAdmin(inbound.chatJid, inbound.senderJid),
            this.roles.isBotAdmin(inbound.chatJid),
        ]);
        return {
            isSelf: this.identity.isSelf(inbound.senderJid) || this.identity.isSelf(msg.key.participantAlt),
            isAdmin,
            botIsAdmin,
        };
    }
}
function toInbound(msg, chatJid, messageId) {
    return {
        chatJid,
        // В группах отправитель — participant; на всякий случай запасной вариант.
        senderJid: msg.key.participant ?? chatJid,
        messageId,
        fromMe: false,
        text: extractText(msg),
        timestampMs: messageTimestampMs(msg),
        rawKey: msg.key,
    };
}
/** messageTimestamp — секунды (number или int64-объект); приводим к миллисекундам. */
function messageTimestampMs(msg) {
    const ts = msg.messageTimestamp;
    if (typeof ts === 'number')
        return ts * 1000;
    if (typeof ts === 'object' && ts !== null && 'toNumber' in ts) {
        const toNumber = ts.toNumber;
        if (typeof toNumber === 'function') {
            const n = toNumber.call(ts);
            if (Number.isFinite(n))
                return n * 1000;
        }
    }
    return Date.now();
}
//# sourceMappingURL=bot.js.map