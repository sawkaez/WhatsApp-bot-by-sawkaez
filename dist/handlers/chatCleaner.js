/** Больше за один раз не удаляем: массовые действия WhatsApp может счесть подозрительными. */
export const CLEAR_MAX = 300;
export const CLEAR_DEFAULT = 50;
/** Удаляет у всех последние сообщения группы, которые бот видел. */
export class ChatCleaner {
    deps;
    busy = new Set();
    constructor(deps) {
        this.deps = deps;
    }
    isBusy(chatJid) {
        return this.busy.has(chatJid);
    }
    /** null — очистка этой группы уже идёт. */
    async clear(chatJid, limit, by) {
        if (this.busy.has(chatJid))
            return null;
        this.busy.add(chatJid);
        const { repos, gateway, logger } = this.deps;
        const result = { deleted: 0, failed: 0 };
        try {
            let failuresInRow = 0;
            for (const m of repos.messageLog.latest(chatJid, Math.min(limit, CLEAR_MAX))) {
                try {
                    await gateway.deleteMessage(chatJid, m.messageId, m.senderJid, m.fromMe, m.rawKey);
                    repos.messageLog.remove(chatJid, m.messageId);
                    result.deleted++;
                    failuresInRow = 0;
                }
                catch (err) {
                    logger.warn({ err, chat: chatJid, messageId: m.messageId }, 'clear: delete failed');
                    result.failed++;
                    if (++failuresInRow >= 5)
                        break; // нет связи или прав — дальше пытаться незачем
                }
                await new Promise((resolve) => setTimeout(resolve, this.deps.delayMs ?? 400));
            }
            repos.adminLog.add(chatJid, by, 'clear', `удалено сообщений: ${result.deleted}`);
            return result;
        }
        finally {
            this.busy.delete(chatJid);
        }
    }
}
//# sourceMappingURL=chatCleaner.js.map