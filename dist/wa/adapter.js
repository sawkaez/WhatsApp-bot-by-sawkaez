/** Адаптер GroupGateway → вызовы Baileys. */
export class BaileysGateway {
    sock;
    logger;
    constructor(sock, logger) {
        this.sock = sock;
        this.logger = logger;
    }
    async sendText(chatJid, text, mentions) {
        const content = { text };
        if (mentions && mentions.length > 0)
            content.mentions = mentions;
        const result = await this.sock.sendMessage(chatJid, content);
        const id = result?.key?.id;
        return typeof id === 'string' ? id : null;
    }
    /**
     * Удаление сообщения для всех. Для чужих сообщений в группе нужно
     * передать participant (автора) и fromMe=false — и бот должен быть админом.
     * Если есть сырой ключ входящего сообщения, используем его целиком:
     * в v7 он несёт participantAlt/addressingMode, которые могут требоваться сервером.
     */
    async deleteMessage(chatJid, messageId, senderJid, fromMe, rawKey) {
        let key;
        if (typeof rawKey === 'object' &&
            rawKey !== null &&
            typeof rawKey.remoteJid === 'string' &&
            typeof rawKey.id === 'string') {
            key = { ...rawKey };
        }
        else {
            key = { remoteJid: chatJid, fromMe, id: messageId };
            if (!fromMe)
                key.participant = senderJid;
        }
        await this.sock.sendMessage(chatJid, { delete: key });
    }
    async removeParticipant(chatJid, userJid) {
        const result = await this.sock.groupParticipantsUpdate(chatJid, [userJid], 'remove');
        // Baileys возвращает массив статусов по участникам; не-2xx считаем ошибкой,
        // иначе тихий отказ (403) выглядел бы как успешный кик.
        // Статус приходит строкой или числом в зависимости от пути разбора — нормализуем.
        if (Array.isArray(result) && result.length > 0) {
            const entry = result[0];
            const status = entry?.status;
            if (status !== undefined && String(status) !== '200') {
                throw new Error(`groupParticipantsUpdate(remove) отклонён, статус ${String(status)}`);
            }
        }
    }
    async setAnnouncement(chatJid, announcement) {
        await this.sock.groupSettingUpdate(chatJid, announcement ? 'announcement' : 'not_announcement');
        this.logger.debug({ chat: chatJid, announcement }, 'group setting updated');
    }
    /**
     * JID участников группы в той форме, в которой их адресует группа
     * (в LID-группах — @lid): именно её нужно передавать в mentions.
     */
    async getParticipants(chatJid) {
        const meta = (await this.sock.groupMetadata(chatJid));
        const raw = meta?.participants;
        if (!Array.isArray(raw))
            return [];
        const out = new Set();
        for (const p of raw) {
            const id = p?.id;
            if (typeof id === 'string' && id !== '')
                out.add(id);
        }
        return [...out];
    }
    /** Закрепить своё сообщение в группе (PinInChat, 7 дней). Требуются права админа. */
    async pinMessage(chatJid, messageId) {
        await this.sock.sendMessage(chatJid, {
            pin: { remoteJid: chatJid, id: messageId, fromMe: true },
            type: 1, // PinInChat.Type.FOR_ALL
            time: 7 * 24 * 3600,
        });
    }
}
//# sourceMappingURL=adapter.js.map