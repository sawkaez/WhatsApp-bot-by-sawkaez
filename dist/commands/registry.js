import { pingCommand, helpCommand, statsCommand } from './general.js';
import { announceCommand, announceallCommand, tagallCommand, addfaqCommand, delfaqCommand, faqCommand, askCommand, botCommand, adviseCommand, } from './assistant.js';
import { warnCommand, unwarnCommand, warnsCommand, banCommand, muteCommand, unmuteCommand, clearCommand, softCommand, antilinkCommand, antispamCommand, addwordCommand, delwordCommand, wordsCommand, welcomeCommand, setwelcomeCommand, allowCommand, disallowCommand, allowlistCommand, settingsCommand, } from './admin.js';
export const everyoneCommands = [pingCommand, helpCommand, statsCommand, faqCommand, askCommand];
export const adminCommands = [
    announceCommand,
    announceallCommand,
    tagallCommand,
    addfaqCommand,
    delfaqCommand,
    botCommand,
    adviseCommand,
    warnCommand,
    unwarnCommand,
    warnsCommand,
    banCommand,
    muteCommand,
    unmuteCommand,
    clearCommand,
    softCommand,
    antilinkCommand,
    antispamCommand,
    addwordCommand,
    delwordCommand,
    wordsCommand,
    welcomeCommand,
    setwelcomeCommand,
    allowCommand,
    disallowCommand,
    allowlistCommand,
    settingsCommand,
];
/** Справка собирается здесь — роутер склеивает секции один раз. */
export const HELP_SECTIONS = [
    {
        title: '📋 Общие команды',
        lines: [
            '`!help` — эта справка',
            '`!ping` — проверить, что бот жив',
            '`!stats` — ваша статистика (топ чата: `!stats top`)',
            '`!faq` — частые вопросы группы',
            '`!ask <вопрос>` — спросить FAQ-помощника',
        ],
    },
    {
        title: '📣 Объявления (админам)',
        lines: [
            '`!announce <текст>` — объявление в эту группу',
            '`!announceall <текст>` — объявление во все группы (владельцу бота)',
            '`!tagall [текст]` — с упоминанием всех участников',
        ],
    },
    {
        title: '🤖 Помощник (админам)',
        lines: [
            '`!bot <фраза>` — команда на русском: «!bot включи антиссылки»',
            '`!advise` — рекомендации по настройке группы',
            '`!addfaq вопрос | ответ` — добавить в FAQ',
            '`!delfaq <номер>` — удалить из FAQ',
        ],
    },
    {
        title: '🔨 Модерация (админам)',
        lines: [
            '`!warn @user [причина]` — выдать предупреждение',
            '`!unwarn @user` — снять одно предупреждение',
            '`!warns @user` — показать варны и историю',
            '`!ban @user` — исключить из группы немедленно',
            '`!mute [минуты]` — закрыть чат (по умолчанию 5, 0 — без таймера)',
            '`!unmute` — открыть чат',
            '`!clear [N]` — удалить последние N сообщений (по умолчанию 50, `all` — до 300)',
        ],
    },
    {
        title: '⚙️ Настройки (админам)',
        lines: [
            '`!antilink on|off` — удалять ссылки вне белого списка',
            '`!antispam on|off` — флуд-контроль',
            '`!soft on|off` — мягкий режим: варны без исключения из группы',
            '`!addword <слово>` / `!delword <слово>` / `!words` — стоп-слова',
            '`!welcome on|off` — приветствие новичков',
            '`!setwelcome <текст>` — шаблон приветствия, {user} — упоминание',
            '`!allow <домен>` / `!disallow <домен>` / `!allowlist` — белый список ссылок',
            '`!settings` — текущие настройки группы',
        ],
    },
];
//# sourceMappingURL=registry.js.map