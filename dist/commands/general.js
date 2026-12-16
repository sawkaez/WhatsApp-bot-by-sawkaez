import { resolveTargets } from './args.js';
import { dayStamp, mentionTag, parsePositiveInt } from '../utils.js';
import { getMentions, getQuotedParticipant } from '../wa/extract.js';
export const pingCommand = {
    name: 'ping',
    description: 'проверка связи',
    groupOnly: false,
    adminOnly: false,
    needsBotAdmin: false,
    async run() {
        return '🏓 Pong!';
    },
};
export const helpCommand = {
    name: 'help',
    description: 'список команд',
    groupOnly: false,
    adminOnly: false,
    needsBotAdmin: false,
    async run(_ctx, deps) {
        return `🤖 *Бот-модератор*\n\n${deps.helpText}`;
    },
};
export const statsCommand = {
    name: 'stats',
    description: 'статистика сообщений',
    groupOnly: true,
    adminOnly: false,
    needsBotAdmin: false,
    async run(ctx, deps) {
        const { args } = ctx.parsed;
        const day = dayStamp(new Date(ctx.msg.timestampMs));
        if (args[0]?.toLowerCase() === 'top') {
            const limit = parsePositiveInt(args[1]) ?? 10;
            const top = deps.repos.stats.top(ctx.chatJid, day, Math.min(limit, 25));
            if (top.length === 0)
                return '📊 За сегодня статистики пока нет.';
            const lines = top.map((t, i) => `${i + 1}. ${mentionTag(t.userJid)} — ${t.messages} сообщ. (удалено: ${t.deleted})`);
            await deps.gateway.sendText(ctx.chatJid, `📊 *Топ чата за сегодня:*\n${lines.join('\n')}`, top.map((t) => t.userJid));
            return null;
        }
        const target = resolveTargets(args, getMentions(ctx.raw), getQuotedParticipant(ctx.raw))[0] ?? ctx.senderJid;
        const totals = deps.repos.stats.getUserTotals(ctx.chatJid, target);
        await deps.gateway.sendText(ctx.chatJid, `📊 ${mentionTag(target)}\nВсего сообщений: ${totals.messages}\nУдалено модерацией: ${totals.deleted}`, [target]);
        return null;
    },
};
//# sourceMappingURL=general.js.map