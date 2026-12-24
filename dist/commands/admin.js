import { CLEAR_DEFAULT, CLEAR_MAX } from '../handlers/chatCleaner.js';
import { extractReason, resolveTargets } from './args.js';
import { getMentions, getQuotedParticipant } from '../wa/extract.js';
import { parseWhitelistDomain } from '../filters/linkFilter.js';
import { mentionTag, parsePositiveInt } from '../utils.js';
function targetsOf(ctx) {
    return resolveTargets(ctx.parsed.args, getMentions(ctx.raw), getQuotedParticipant(ctx.raw));
}
/**
 * Защита от дурака: делит цели на «можно наказывать» и «защищённые»
 * (админы группы, бот, сам автор команды). Защищённые цели отклоняются
 * с пояснением, обычные наказываются — одна защищённая цель в списке
 * больше не ветирует всю команду.
 */
async function splitTargets(ctx, deps, targets, verb) {
    const allowed = [];
    const blocked = [];
    for (const t of targets) {
        if (deps.identity.isSelf(t)) {
            blocked.push(`🤖 На себя ${verb} не буду.`);
            continue;
        }
        if (t === ctx.senderJid) {
            blocked.push(`🙃 ${mentionTag(t)}, самонаказание — это странно.`);
            continue;
        }
        if (await deps.roles.isGroupAdmin(ctx.chatJid, t)) {
            blocked.push(`🛡 ${mentionTag(t)} — администратор группы, ${verb} его(её) нельзя.`);
            continue;
        }
        allowed.push(t);
    }
    if (blocked.length > 0) {
        await deps.gateway.sendText(ctx.chatJid, blocked.join('\n'), targets.filter((t) => !deps.identity.isSelf(t)));
    }
    return allowed;
}
/* ---------- Предупреждения ---------- */
export const warnCommand = {
    name: 'warn',
    description: 'выдать предупреждение',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: false,
    async run(ctx, deps) {
        const targets = targetsOf(ctx);
        if (targets.length === 0) {
            return `ℹ️ Укажите, кому выдать варн: ${deps.config.prefix}warn @user [причина] (или ответьте командой на сообщение нарушителя).`;
        }
        const allowed = await splitTargets(ctx, deps, targets, 'выдавать предупреждение');
        if (allowed.length === 0)
            return null;
        const reason = extractReason(ctx.parsed.raw) || 'без причины';
        for (const t of allowed) {
            await deps.warns.applyWarn(ctx.chatJid, t, reason, ctx.senderJid);
        }
        return null; // WarnService уже отправил уведомления
    },
};
export const unwarnCommand = {
    name: 'unwarn',
    description: 'снять одно предупреждение',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: false,
    async run(ctx, deps) {
        const targets = targetsOf(ctx);
        if (targets.length === 0) {
            return `ℹ️ Укажите, с кого снять варн: ${deps.config.prefix}unwarn @user`;
        }
        for (const t of targets) {
            const left = deps.repos.warns.remove(ctx.chatJid, t);
            await deps.gateway.sendText(ctx.chatJid, `✅ ${mentionTag(t)}: одно предупреждение снято. Осталось: ${left}.`, [t]);
        }
        return null;
    },
};
export const warnsCommand = {
    name: 'warns',
    description: 'показать варны пользователя',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: false,
    async run(ctx, deps) {
        const target = targetsOf(ctx)[0] ?? ctx.senderJid;
        const count = deps.repos.warns.get(ctx.chatJid, target);
        const history = deps.repos.warns.history(ctx.chatJid, target, 5);
        const lines = [`📋 ${mentionTag(target)}: ${count}/${deps.config.maxWarns} предупреждений.`];
        if (history.length > 0) {
            lines.push('*Последние:*');
            for (const h of history) {
                const date = new Date(h.createdAt * 1000).toLocaleString('ru-RU');
                const by = h.adminJid ? ` (от @${h.adminJid.split('@')[0]})` : ' (автоматически)';
                lines.push(`• ${date}${by}: ${h.reason || 'без причины'}`);
            }
        }
        await deps.gateway.sendText(ctx.chatJid, lines.join('\n'), [target, ...history.map((h) => h.adminJid).filter((j) => j !== null)]);
        return null;
    },
};
export const banCommand = {
    name: 'ban',
    description: 'исключить из группы немедленно',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: true,
    async run(ctx, deps) {
        const targets = targetsOf(ctx);
        if (targets.length === 0) {
            return `ℹ️ Укажите, кого исключить: ${deps.config.prefix}ban @user`;
        }
        const allowed = await splitTargets(ctx, deps, targets, 'исключать');
        if (allowed.length === 0)
            return null;
        for (const t of allowed) {
            try {
                await deps.gateway.removeParticipant(ctx.chatJid, t);
                deps.repos.warns.reset(ctx.chatJid, t);
                await deps.gateway.sendText(ctx.chatJid, `🔨 ${mentionTag(t)} исключён(а) из группы.`, [t]);
                deps.repos.adminLog.add(ctx.chatJid, t, 'ban', `админом ${ctx.senderJid}`);
                deps.logger.info({ chat: ctx.chatJid, user: t, by: ctx.senderJid }, 'user banned by admin');
            }
            catch (err) {
                deps.logger.error({ err, chat: ctx.chatJid, user: t }, 'ban failed');
                await deps.gateway.sendText(ctx.chatJid, `❌ Не удалось исключить ${mentionTag(t)}. Возможно, это администратор или у меня нет нужных прав.`, [t]);
            }
        }
        return null;
    },
};
/* ---------- Мьют чата ---------- */
export const muteCommand = {
    name: 'mute',
    description: 'закрыть чат для всех, кроме админов',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: true,
    async run(ctx, deps) {
        const rawMinutes = ctx.parsed.args[0];
        let minutes = 5;
        if (rawMinutes !== undefined) {
            if (rawMinutes === '0') {
                minutes = 0; // без таймера, до !unmute
            }
            else {
                const parsed = parsePositiveInt(rawMinutes);
                if (!parsed)
                    return `ℹ️ Укажите длительность в минутах: ${deps.config.prefix}mute 10 (0 — без таймера).`;
                minutes = Math.min(parsed, 24 * 60); // не больше суток
            }
        }
        if (minutes === 0) {
            await deps.gateway.setAnnouncement(ctx.chatJid, true);
            // Снимаем возможный активный таймер: иначе планировщик откроет
            // «бессрочный» мьют по старой записи, когда тот истечёт.
            deps.repos.mutes.clear(ctx.chatJid);
            return `🔇 Чат закрыт для участников БЕЗ ТАЙМЕРА (только админы могут писать). Автоматически НЕ откроется — открыть вручную: ${deps.config.prefix}unmute.`;
        }
        const until = await deps.mutes.mute(ctx.chatJid, minutes);
        const time = new Date(until).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
        return `🔇 Чат закрыт на ${minutes} мин (до ~${time}). Откроется автоматически или по ${deps.config.prefix}unmute.`;
    },
};
export const unmuteCommand = {
    name: 'unmute',
    description: 'открыть чат',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: true,
    async run(ctx, deps) {
        await deps.mutes.unmute(ctx.chatJid);
        return '🔊 Чат открыт — все могут писать.';
    },
};
/* ---------- Очистка чата ---------- */
export const clearCommand = {
    name: 'clear',
    description: 'удалить последние сообщения у всех',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: true,
    async run(ctx, deps) {
        const arg = ctx.parsed.args[0]?.toLowerCase();
        const limit = arg === undefined ? CLEAR_DEFAULT : arg === 'all' || arg === 'все' ? CLEAR_MAX : parsePositiveInt(arg);
        if (!limit) {
            return `ℹ️ Формат: ${deps.config.prefix}clear [сколько] — например, ${deps.config.prefix}clear 20 или ${deps.config.prefix}clear all (до ${CLEAR_MAX}).`;
        }
        if (deps.cleaner.isBusy(ctx.chatJid))
            return '⏳ Очистка уже идёт.';
        // Саму команду убираем отдельно, чтобы она не вошла в счёт.
        const { msg } = ctx;
        deps.repos.messageLog.remove(ctx.chatJid, msg.messageId);
        await deps.gateway
            .deleteMessage(ctx.chatJid, msg.messageId, msg.senderJid, msg.fromMe, msg.rawKey)
            .catch(() => undefined);
        const result = await deps.cleaner.clear(ctx.chatJid, limit, ctx.senderJid);
        if (!result)
            return '⏳ Очистка уже идёт.';
        if (result.deleted === 0 && result.failed === 0) {
            return 'ℹ️ Удалять нечего: я вижу только сообщения, пришедшие при мне за последние 60 часов.';
        }
        return `🧹 Удалено сообщений: ${result.deleted}.${result.failed > 0 ? ` Не удалось: ${result.failed}.` : ''}`;
    },
};
/* ---------- Переключатели ---------- */
function toggleCommand(name, label) {
    return {
        name,
        description: `${label}: on/off`,
        groupOnly: true,
        adminOnly: true,
        needsBotAdmin: false,
        async run(ctx, deps) {
            const arg = ctx.parsed.args[0]?.toLowerCase();
            if (arg !== 'on' && arg !== 'off') {
                const cur = deps.repos.chats.get(ctx.chatJid);
                const state = name === 'antilink' ? cur.antilink : name === 'antispam' ? cur.antispam : name === 'soft' ? cur.softMode : cur.welcomeEnabled;
                return `ℹ️ ${label} сейчас: ${state ? 'включено ✅' : 'выключено ❌'}. Изменить: ${deps.config.prefix}${name} on|off`;
            }
            deps.repos.chats.setToggle(ctx.chatJid, name, arg === 'on');
            return arg === 'on' ? `✅ ${label} включено.` : `❌ ${label} выключено.`;
        },
    };
}
export const antilinkCommand = toggleCommand('antilink', 'Анти-ссылки');
export const antispamCommand = toggleCommand('antispam', 'Анти-спам');
export const welcomeCommand = toggleCommand('welcome', 'Приветствия');
export const softCommand = toggleCommand('soft', 'Мягкий режим (варны без исключения)');
/* ---------- Стоп-слова ---------- */
export const addwordCommand = {
    name: 'addword',
    description: 'добавить стоп-слово',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: false,
    async run(ctx, deps) {
        const word = ctx.parsed.raw;
        if (!word)
            return `ℹ️ Формат: ${deps.config.prefix}addword <слово или фраза>`;
        if (word.length > 100)
            return 'ℹ️ Слишком длинный паттерн (максимум 100 символов).';
        const added = deps.repos.badwords.add(ctx.chatJid, word, false);
        return added
            ? `✅ Стоп-слово добавлено: «${word}». Сообщения с ним будут удаляться.`
            : `ℹ️ «${word}» уже в списке.`;
    },
};
export const delwordCommand = {
    name: 'delword',
    description: 'убрать стоп-слово',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: false,
    async run(ctx, deps) {
        const word = ctx.parsed.raw;
        if (!word)
            return `ℹ️ Формат: ${deps.config.prefix}delword <слово>`;
        const removed = deps.repos.badwords.remove(ctx.chatJid, word);
        return removed ? `✅ «${word}» удалено из стоп-списка.` : `ℹ️ «${word}» в списке не было.`;
    },
};
export const wordsCommand = {
    name: 'words',
    description: 'список стоп-слов',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: false,
    async run(ctx, deps) {
        const list = deps.repos.badwords.list(ctx.chatJid);
        if (list.length === 0)
            return `📝 Стоп-список пуст. Добавить: ${deps.config.prefix}addword <слово>`;
        const lines = list.map((w) => `• ${w.isRegex ? `regex: /${w.pattern}/` : w.pattern}`);
        return `📝 *Стоп-слова группы (${list.length}):*\n${lines.join('\n')}`;
    },
};
/* ---------- Приветствие ---------- */
export const setwelcomeCommand = {
    name: 'setwelcome',
    description: 'шаблон приветствия, {user} — упоминание новичка',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: false,
    async run(ctx, deps) {
        const text = ctx.parsed.raw;
        if (!text) {
            const cur = deps.repos.chats.get(ctx.chatJid).welcomeText;
            return `ℹ️ Текущий шаблон:\n${cur}\n\nИзменить: ${deps.config.prefix}setwelcome <текст>. {user} заменится на упоминание.`;
        }
        if (text.length > 500)
            return 'ℹ️ Слишком длинный шаблон (максимум 500 символов).';
        deps.repos.chats.setWelcomeText(ctx.chatJid, text);
        return `✅ Шаблон приветствия обновлён:\n${text}`;
    },
};
/* ---------- Белый список доменов ---------- */
export const allowCommand = {
    name: 'allow',
    description: 'добавить домен в белый список',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: false,
    async run(ctx, deps) {
        const domain = parseWhitelistDomain(ctx.parsed.args[0] ?? '');
        if (!domain)
            return `ℹ️ Формат: ${deps.config.prefix}allow <домен>, например: ${deps.config.prefix}allow github.com`;
        const added = deps.repos.whitelist.add(ctx.chatJid, domain);
        return added
            ? `✅ Домен ${domain} (и его поддомены) разрешён.`
            : `ℹ️ Домен ${domain} уже в белом списке.`;
    },
};
export const disallowCommand = {
    name: 'disallow',
    description: 'убрать домен из белого списка',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: false,
    async run(ctx, deps) {
        const domain = ctx.parsed.args[0];
        if (!domain)
            return `ℹ️ Формат: ${deps.config.prefix}disallow <домен>`;
        const removed = deps.repos.whitelist.remove(ctx.chatJid, domain);
        return removed ? `✅ Домен ${domain.toLowerCase()} удалён из белого списка.` : `ℹ️ Домена ${domain.toLowerCase()} не было в списке.`;
    },
};
export const allowlistCommand = {
    name: 'allowlist',
    description: 'показать белый список доменов',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: false,
    async run(ctx, deps) {
        const chatList = deps.repos.whitelist.list(ctx.chatJid);
        const global = deps.config.linkWhitelist;
        if (chatList.length === 0 && global.length === 0) {
            return `🔗 Белый список пуст — при включённом анти-линке все ссылки удаляются. Добавить: ${deps.config.prefix}allow <домен>`;
        }
        const parts = [];
        if (chatList.length > 0)
            parts.push(`*Групповой:*\n${chatList.map((d) => `• ${d}`).join('\n')}`);
        if (global.length > 0)
            parts.push(`*Глобальный (из конфига бота):*\n${global.map((d) => `• ${d}`).join('\n')}`);
        return `🔗 *Белый список доменов:*\n${parts.join('\n\n')}`;
    },
};
/* ---------- Настройки ---------- */
export const settingsCommand = {
    name: 'settings',
    description: 'текущие настройки группы',
    groupOnly: true,
    adminOnly: true,
    needsBotAdmin: false,
    async run(ctx, deps) {
        const s = deps.repos.chats.get(ctx.chatJid);
        const words = deps.repos.badwords.list(ctx.chatJid).length;
        const domains = deps.repos.whitelist.list(ctx.chatJid).length + deps.config.linkWhitelist.length;
        const on = (b) => (b ? 'вкл ✅' : 'выкл ❌');
        return [
            '⚙️ *Настройки группы:*',
            `• Анти-ссылки: ${on(s.antilink)} (белых доменов: ${domains})`,
            `• Анти-спам: ${on(s.antispam)} (лимит: ${deps.config.spamMaxMessages} сообщ. за ${deps.config.spamWindowSeconds} сек)`,
            `• Стоп-слова: ${words > 0 ? `вкл ✅ (${words} шт.)` : 'выкл ❌ (список пуст)'}`,
            `• Приветствия: ${on(s.welcomeEnabled)}`,
            `• Шаблон: «${s.welcomeText}»`,
            s.softMode ? '• Мягкий режим: вкл ✅ (сам никого не исключаю)' : `• Варнов до кика: ${deps.config.maxWarns}`,
        ].join('\n');
    },
};
//# sourceMappingURL=admin.js.map