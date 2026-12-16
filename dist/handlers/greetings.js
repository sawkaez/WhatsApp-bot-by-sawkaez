import { mentionTag } from '../utils.js';
/** Приветствие новых участников группы (событие group-participants.update, action=add). */
export class GreetingsHandler {
    deps;
    constructor(deps) {
        this.deps = deps;
    }
    async handleJoins(chatJid, joinedJids) {
        const settings = this.deps.repos.chats.get(chatJid);
        if (!settings.welcomeEnabled)
            return;
        const targets = joinedJids.filter((j) => !this.deps.identity.isSelf(j));
        if (targets.length === 0)
            return;
        const tags = targets.map(mentionTag).join(' ');
        const text = settings.welcomeText.split('{user}').join(tags);
        try {
            await this.deps.gateway.sendText(chatJid, text, targets);
            this.deps.logger.info({ chat: chatJid, joined: targets.length }, 'welcome sent');
        }
        catch (err) {
            this.deps.logger.warn({ err, chat: chatJid }, 'failed to send welcome');
        }
    }
}
//# sourceMappingURL=greetings.js.map