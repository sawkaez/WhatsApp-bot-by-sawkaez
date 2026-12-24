import { parseNlu } from '../assistant/nlu.js';
import { adviseForChat } from '../assistant/advisor.js';
import { dayStamp } from '../utils.js';
/* ---------- Объявления ---------- */
async function runAnnounce(ctx, deps, target, mentionAll) {
    const text = ctx.parsed.raw;
    if (!text) {
        return `ℹ️ Формат: ${deps.config.prefix}${ctx.parsed.name} <текст объявления>`;
    }
    if (text.length > 2000)
        return 'ℹ️ Слишком длинный текст (максимум 2000 символов).';
    const { id, result } = await deps.announcements.createAndMaybeSend({
        content: text,
        targetJids: target,
        mentionAll,
        pinMessage: false,
        schedule: null,
    });
    if (!result)
        return `✅ Объявление создано (id ${id}).`;
    if (result.failed.length > 0) {
        return `⚠️ Отправлено в ${result.sent} групп(у), ошибки в ${result.failed.length} (см. логи). id ${id}.`;
    }
    return `✅ Объявление отправлено${target === 'all' ? ` в ${result.sent} групп(у)` : ''} (id ${id}).`;
}
export const announceCommand = {
    name: 'announce',
    description: 'объявление в текущую группу',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: false,
    run: (ctx, deps) => runAnnounce(ctx, deps, [ctx.chatJid], false),
};
export const announceallCommand = {
    name: 'announceall',
    description: 'объявление во все группы бота',
    groupOnly: true,
    adminOnly: true,
    // Админ одной группы не должен писать от имени бота в чужие.
    ownerOnly: true,
    needsBotAdmin: false,
    run: (ctx, deps) => runAnnounce(ctx, deps, 'all', false),
};
export const tagallCommand = {
    name: 'tagall',
    description: 'объявление с упоминанием всех участников',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: false,
    async run(ctx, deps) {
        const text = ctx.parsed.raw || '🔔 Внимание всем!';
        if (text.length > 2000)
            return 'ℹ️ Слишком длинный текст (максимум 2000 символов).';
        // Упоминания передаются массивом без «@» в тексте — участники получат
        // уведомление, но сообщение остаётся чистым.
        const { id, result } = await deps.announcements.createAndMaybeSend({
            content: text,
            targetJids: [ctx.chatJid],
            mentionAll: true,
            pinMessage: false,
            schedule: null,
        });
        if (result?.failed.length)
            return '⚠️ Не удалось отправить (проверьте права бота).';
        return null; // само объявление уже в чате; id в логах
    },
};
/* ---------- FAQ ---------- */
export const addfaqCommand = {
    name: 'addfaq',
    description: 'добавить пару «вопрос | ответ» в FAQ группы',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: false,
    async run(ctx, deps) {
        const raw = ctx.parsed.raw;
        const parts = raw.split('|').map((s) => s.trim());
        if (parts.length < 2 || !parts[0] || !parts[1]) {
            return `ℹ️ Формат: ${deps.config.prefix}addfaq вопрос | ответ`;
        }
        if (parts[0].length > 300 || parts[1].length > 1000) {
            return 'ℹ️ Вопрос — до 300 символов, ответ — до 1000.';
        }
        const id = deps.repos.faq.add(ctx.chatJid, parts[0], parts.slice(1).join(' | '));
        return `✅ FAQ #${id} добавлен: «${parts[0]}»`;
    },
};
export const delfaqCommand = {
    name: 'delfaq',
    description: 'удалить запись FAQ по номеру',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: false,
    async run(ctx, deps) {
        const id = Number.parseInt(ctx.parsed.args[0] ?? '', 10);
        if (!Number.isFinite(id))
            return `ℹ️ Формат: ${deps.config.prefix}delfaq <номер> (см. ${deps.config.prefix}faq)`;
        const removed = deps.repos.faq.remove(ctx.chatJid, id);
        return removed ? `✅ FAQ #${id} удалён.` : `ℹ️ FAQ #${id} не найден в этой группе.`;
    },
};
export const faqCommand = {
    name: 'faq',
    description: 'список частых вопросов группы',
    groupOnly: true,
    adminOnly: false,
    needsBotAdmin: false,
    async run(ctx, deps) {
        const list = deps.repos.faq.list(ctx.chatJid);
        if (list.length === 0) {
            return `❓ FAQ группы пуст. Задать вопрос можно командой ${deps.config.prefix}ask <вопрос>.`;
        }
        const lines = list.slice(0, 30).map((f) => `*#${f.id}* ${f.question}`);
        return `❓ *Частые вопросы:*\n${lines.join('\n')}\n\nОтвет: ${deps.config.prefix}ask <вопрос>`;
    },
};
export const askCommand = {
    name: 'ask',
    description: 'спросить FAQ-помощника',
    groupOnly: true,
    adminOnly: false,
    needsBotAdmin: false,
    async run(ctx, deps) {
        const q = ctx.parsed.raw;
        if (!q)
            return `ℹ️ Формат: ${deps.config.prefix}ask <вопрос>`;
        return deps.faq.answerText(ctx.chatJid, q);
    },
};
/* ---------- NLU для админов («!bot …») ---------- */
export const botCommand = {
    name: 'bot',
    description: 'команда на естественном языке («!bot включи антиссылки»)',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: false,
    async run(ctx, deps) {
        const phrase = ctx.parsed.raw;
        if (!phrase) {
            return `ℹ️ Примеры: ${deps.config.prefix}bot включи антиссылки · выключи спам · добавь стоп-слово казино · замуть чат на 10 · покажи статистику`;
        }
        const intent = parseNlu(phrase);
        const p = deps.config.prefix;
        switch (intent.kind) {
            case 'toggle': {
                const labels = { antilink: 'Анти-ссылки', antispam: 'Анти-спам', welcome: 'Приветствия' };
                deps.repos.chats.setToggle(ctx.chatJid, intent.feature, intent.value);
                return `✅ ${labels[intent.feature]} ${intent.value ? 'включено' : 'выключено'}.`;
            }
            case 'addword': {
                if (intent.word.length > 100)
                    return 'ℹ️ Слишком длинный паттерн (максимум 100 символов).';
                const added = deps.repos.badwords.add(ctx.chatJid, intent.word, false);
                return added ? `✅ Стоп-слово «${intent.word}» добавлено.` : `ℹ️ «${intent.word}» уже в списке.`;
            }
            case 'delword': {
                const removed = deps.repos.badwords.remove(ctx.chatJid, intent.word);
                return removed ? `✅ «${intent.word}» удалено из стоп-списка.` : `ℹ️ «${intent.word}» в списке не было.`;
            }
            case 'mute': {
                if (!(await deps.roles.isBotAdmin(ctx.chatJid))) {
                    return '⚠️ Чтобы закрыть чат, мне нужны права администратора группы.';
                }
                const minutes = Math.min(intent.minutes ?? 5, 24 * 60);
                await deps.mutes.mute(ctx.chatJid, minutes);
                return `🔇 Чат закрыт на ${minutes} мин. Открыть: ${p}unmute.`;
            }
            case 'unmute': {
                if (!(await deps.roles.isBotAdmin(ctx.chatJid))) {
                    return '⚠️ Чтобы открыть чат, мне нужны права администратора группы.';
                }
                await deps.mutes.unmute(ctx.chatJid);
                return '🔊 Чат открыт.';
            }
            case 'stats': {
                const top = deps.repos.stats.top(ctx.chatJid, dayStamp(), 5);
                if (top.length === 0)
                    return '📊 За сегодня статистики пока нет.';
                const lines = top.map((t, i) => `${i + 1}. @${t.userJid.split('@')[0]} — ${t.messages} сообщ. (удалено: ${t.deleted})`);
                return `📊 *Топ чата за сегодня:*\n${lines.join('\n')}`;
            }
            case 'help':
                return `🤖 *Понимаю фразы вроде:*\n• включи/выключи антиссылки (антиспам, приветствия)\n• добавь/удали стоп-слово <слово>\n• замуть чат на N минут / размуть чат\n• покажи статистику\n\nПолный список команд: ${p}help`;
            case 'unknown':
                return `🤔 Не понял фразу «${intent.text}». Попробуйте, например: «${p}bot включи антиссылки» или «${p}bot добавь стоп-слово казино». Полная справка: ${p}help`;
        }
    },
};
/* ---------- Советник админа ---------- */
export const adviseCommand = {
    name: 'advise',
    description: 'рекомендации помощника по настройке группы',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: false,
    async run(ctx, deps) {
        const advice = adviseForChat(deps.repos, ctx.chatJid);
        if (advice.length === 0) {
            return '✅ Замечаний нет: настройки группы выглядят разумно, аномалий в журнале модерации не видно.';
        }
        const lines = advice.map((a, i) => `${i + 1}. ${a.text}`);
        return `🧭 *Рекомендации помощника:*\n${lines.join('\n')}`;
    },
};
//# sourceMappingURL=assistant.js.map