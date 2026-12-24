import { mentionTag } from '../utils.js';
/**
 * Единая точка выдачи предупреждений — используется и автомодерацией,
 * и командой !warn. Инкапсулирует эскалацию: при достижении лимита
 * пользователь исключается из группы, счётчик сбрасывается
 * (в мягком режиме группы — решение остаётся за админами).
 */
export class WarnService {
    deps;
    /** Серийная цепочка на (chat,user): параллельные applyWarn не должны дважды кикать. */
    locks = new Map();
    constructor(deps) {
        this.deps = deps;
    }
    /**
     * Выдать варн. adminJid — кто выдал (null = автоматика бота).
     * Ошибки WhatsApp не бросает: они логируются и отражаются в результате.
     * Гонки сериализуются по (chat, user): несколько одновременных варнов
     * одному нарушителю выполняются строго по очереди.
     */
    applyWarn(chatJid, targetJid, reason, adminJid) {
        const key = `${chatJid}|${targetJid}`;
        const prev = this.locks.get(key) ?? Promise.resolve();
        const next = prev.then(() => this.applyWarnLocked(chatJid, targetJid, reason, adminJid));
        // В цепочке храним «хвост», который никогда не реджектится: сбой одного варна
        // (например, ошибка БД) не блокирует следующие и не роняет процесс.
        const tail = next.then(() => undefined, () => undefined);
        this.locks.set(key, tail);
        void tail.then(() => {
            if (this.locks.get(key) === tail)
                this.locks.delete(key);
        });
        return next;
    }
    async applyWarnLocked(chatJid, targetJid, reason, adminJid) {
        const { repos, gateway, config, logger } = this.deps;
        const count = repos.warns.add(chatJid, targetJid, adminJid, reason);
        const tag = mentionTag(targetJid);
        logger.info({ chat: chatJid, user: targetJid, count, reason, by: adminJid ?? 'auto' }, 'warn issued');
        repos.adminLog.add(chatJid, targetJid, 'warn', `${count}/${config.maxWarns}: ${reason}`);
        if (count < config.maxWarns) {
            await this.safeSend(chatJid, `⚠️ ${tag} получил(а) предупреждение ${count}/${config.maxWarns}.\nПричина: ${reason}`, [targetJid]);
            return { count, kicked: false };
        }
        if (repos.chats.get(chatJid).softMode) {
            await this.safeSend(chatJid, `⚠️ ${tag}: предупреждений уже ${count} (лимит ${config.maxWarns}).\nПричина: ${reason}\nВключён мягкий режим: никого не исключаю, решают администраторы.`, [targetJid]);
            return { count, kicked: false };
        }
        try {
            await gateway.removeParticipant(chatJid, targetJid);
            repos.warns.reset(chatJid, targetJid);
            logger.info({ chat: chatJid, user: targetJid }, 'user kicked after reaching warn limit');
            repos.adminLog.add(chatJid, targetJid, 'kick', `достигнут лимит ${config.maxWarns} варнов`);
            await this.safeSend(chatJid, `🔨 ${tag} исключён(а) из группы: ${config.maxWarns}/${config.maxWarns} предупреждений. Последняя причина: ${reason}`, [targetJid]);
            return { count, kicked: true };
        }
        catch (err) {
            logger.error({ err, chat: chatJid, user: targetJid }, 'kick after warn limit failed');
            await this.safeSend(chatJid, `⚠️ ${tag} набрал(а) ${count}/${config.maxWarns} предупреждений, но исключить не удалось — проверьте, что я администратор группы.`, [targetJid]);
            return { count, kicked: false, kickError: err instanceof Error ? err.message : String(err) };
        }
    }
    async safeSend(chatJid, text, mentions) {
        try {
            await this.deps.gateway.sendText(chatJid, text, mentions);
        }
        catch (err) {
            this.deps.logger.warn({ err, chat: chatJid }, 'failed to send warn notice');
        }
    }
}
//# sourceMappingURL=warnService.js.map