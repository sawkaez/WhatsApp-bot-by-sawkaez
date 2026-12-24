import { beforeEach, describe, expect, it } from 'vitest';
import { AnnouncementEngine } from '../src/announcements/engine.js';
import { CommandRouter } from '../src/commands/index.js';
import { loadConfig, type AppConfig } from '../src/config.js';
import { createDb, createRepos, type Repos } from '../src/db/index.js';
import { FaqHandler } from '../src/handlers/faq.js';
import { ChatCleaner } from '../src/handlers/chatCleaner.js';
import { WarnService } from '../src/handlers/warnService.js';
import { MuteScheduler } from '../src/middlewares/muteScheduler.js';
import type { BotIdentity, ChatRoles, InboundMessage } from '../src/ports.js';
import { FakeGateway, silentLogger } from './fakes.js';

const CHAT = '12345@g.us';
const ADMIN = '79009998877@s.whatsapp.net';
const OTHER_ADMIN = '79006667788@s.whatsapp.net';
const USER = '79001112233@s.whatsapp.net';
const BOT = '77000000000@s.whatsapp.net';
const TARGET = '79005554433@s.whatsapp.net';

let repos: Repos;
let gw: FakeGateway;
let router: CommandRouter;
let cfg: AppConfig;
let now: number;
let seq: number;
let botAdmin: boolean;

const admins = new Set<string>([ADMIN, OTHER_ADMIN]);
const roles: ChatRoles = {
  async isGroupAdmin(_chat, user) {
    return admins.has(user);
  },
  async isBotAdmin() {
    return botAdmin;
  },
};
const identity: BotIdentity = { isSelf: (jid) => jid === BOT };

function msg(text: string, senderJid: string): InboundMessage {
  return { chatJid: CHAT, senderJid, messageId: `c${++seq}`, fromMe: false, text, timestampMs: now };
}

/** Сырое сообщение с упоминанием — как приходит из WhatsApp. */
function rawMention(text: string, jids: string[]): unknown {
  return { message: { extendedTextMessage: { text, contextInfo: { mentionedJid: jids } } } };
}

beforeEach(() => {
  repos = createRepos(createDb(':memory:'));
  gw = new FakeGateway();
  cfg = loadConfig({});
  now = Date.now();
  seq = 0;
  botAdmin = true;
  const logger = silentLogger();
  router = new CommandRouter({
    repos,
    gateway: gw,
    roles,
    identity,
    config: cfg,
    warns: new WarnService({ repos, gateway: gw, config: cfg, logger }),
    mutes: new MuteScheduler({ mutes: repos.mutes, gateway: gw, logger, now: () => now }),
    cleaner: new ChatCleaner({ repos, gateway: gw, logger, delayMs: 0 }),
    announcements: new AnnouncementEngine({ repos, gateway: gw, logger }),
    faq: new FaqHandler({ repos, gateway: gw, config: cfg, logger }),
    logger,
  });
});

describe('CommandRouter: диспетчеризация', () => {
  it('обычный текст — не команда', async () => {
    expect(await router.dispatch(msg('привет', USER), true, null)).toBe(false);
    expect(gw.sent).toEqual([]);
  });

  it('неизвестная команда — false (уйдёт в автомодерацию)', async () => {
    expect(await router.dispatch(msg('!несуществующая', USER), true, null)).toBe(false);
  });

  it('!ping отвечает всем', async () => {
    expect(await router.dispatch(msg('!ping', USER), true, null)).toBe(true);
    expect(gw.sentText()).toContain('Pong');
  });

  it('!help содержит основные разделы', async () => {
    await router.dispatch(msg('!help', USER), true, null);
    expect(gw.sentText()).toContain('Бот-модератор');
    expect(gw.sentText()).toContain('!warn');
  });
});

describe('CommandRouter: права доступа', () => {
  it('админская команда от обычного участника — отказ', async () => {
    await router.dispatch(msg('!antilink on', USER), true, null);
    expect(gw.sentText()).toContain('нет прав администратора');
    expect(repos.chats.get(CHAT).antilink).toBe(false); // не применилось
  });

  it('needsBotAdmin: без прав бота — вежливый отказ', async () => {
    botAdmin = false;
    await router.dispatch(msg('!ban @79005554433', ADMIN), true, rawMention('!ban @79005554433', [TARGET]));
    expect(gw.sentText()).toContain('мне нужны права администратора');
    expect(gw.removed).toEqual([]);
  });

  it('групповая команда в личке — отказ', async () => {
    await router.dispatch(msg('!warn @x', ADMIN), false, null);
    expect(gw.sentText()).toContain('только в группах');
  });
});

describe('Команды модерации', () => {
  it('!warn по упоминанию выдаёт варн', async () => {
    await router.dispatch(msg('!warn @79005554433 флуд', ADMIN), true, rawMention('!warn @79005554433 флуд', [TARGET]));
    expect(repos.warns.get(CHAT, TARGET)).toBe(1);
    expect(gw.sentText()).toContain('1/3');
  });

  it('!warn без цели — подсказка', async () => {
    await router.dispatch(msg('!warn', ADMIN), true, null);
    expect(gw.sentText()).toContain('Укажите, кому выдать варн');
  });

  it('!warn другому админу — отказ (защита от дурака)', async () => {
    await router.dispatch(msg('!warn @79006667788', ADMIN), true, rawMention('!warn @79006667788', [OTHER_ADMIN]));
    expect(repos.warns.get(CHAT, OTHER_ADMIN)).toBe(0);
    expect(gw.sentText()).toContain('администратор группы');
  });

  it('!warn самому себе — отказ', async () => {
    await router.dispatch(msg('!warn @79009998877', ADMIN), true, rawMention('!warn @79009998877', [ADMIN]));
    expect(repos.warns.get(CHAT, ADMIN)).toBe(0);
  });

  it('!warn боту — отказ', async () => {
    await router.dispatch(msg('!warn @77000000000', ADMIN), true, rawMention('!warn @77000000000', [BOT]));
    expect(gw.sentText()).toContain('На себя');
  });

  it('!unwarn снимает один варн', async () => {
    repos.warns.add(CHAT, TARGET, ADMIN, 'было');
    await router.dispatch(msg('!unwarn @79005554433', ADMIN), true, rawMention('!unwarn @79005554433', [TARGET]));
    expect(repos.warns.get(CHAT, TARGET)).toBe(0);
    expect(gw.sentText()).toContain('Осталось: 0');
  });

  it('!warns показывает счётчик и историю', async () => {
    repos.warns.add(CHAT, TARGET, ADMIN, 'реклама');
    await router.dispatch(msg('!warns @79005554433', ADMIN), true, rawMention('!warns @79005554433', [TARGET]));
    expect(gw.sentText()).toContain('1/3');
    expect(gw.sentText()).toContain('реклама');
  });

  it('!ban исключает и сбрасывает варны', async () => {
    repos.warns.add(CHAT, TARGET, ADMIN, 'x');
    await router.dispatch(msg('!ban @79005554433', ADMIN), true, rawMention('!ban @79005554433', [TARGET]));
    expect(gw.removed).toEqual([{ chatJid: CHAT, userJid: TARGET }]);
    expect(repos.warns.get(CHAT, TARGET)).toBe(0);
    expect(gw.sentText()).toContain('исключён');
  });

  it('!ban админа — отказ', async () => {
    await router.dispatch(msg('!ban @79009998877', ADMIN), true, rawMention('!ban @79009998877', [ADMIN]));
    expect(gw.removed).toEqual([]);
  });

  it('!ban: смешанный список — защищённый отклонён, обычный исключён', async () => {
    await router.dispatch(
      msg('!ban @79006667788 @79005554433', ADMIN),
      true,
      rawMention('!ban @79006667788 @79005554433', [OTHER_ADMIN, TARGET]),
    );
    expect(gw.removed).toEqual([{ chatJid: CHAT, userJid: TARGET }]); // обычный исключён
    expect(gw.sentText()).toContain('администратор группы'); // про защищённого объяснили
  });

  it('!ban: ошибка WhatsApp при исключении — сообщение об ошибке, процесс не падает', async () => {
    gw.failRemove = true;
    await router.dispatch(msg('!ban @79005554433', ADMIN), true, rawMention('!ban @79005554433', [TARGET]));
    expect(gw.sentText()).toContain('Не удалось исключить');
  });

  it('!mute 0 после таймера: снимает старую запись (бессрочный не откроется по таймеру)', async () => {
    await router.dispatch(msg('!mute 10', ADMIN), true, null);
    expect(repos.mutes.get(CHAT)).not.toBeNull();
    await router.dispatch(msg('!mute 0', ADMIN), true, null);
    expect(repos.mutes.get(CHAT)).toBeNull(); // запись таймера снята
    expect(gw.sentText()).toContain('БЕЗ ТАЙМЕРА');
  });

  it('!mute 2000 клампится до суток (1440 минут)', async () => {
    await router.dispatch(msg('!mute 2000', ADMIN), true, null);
    expect(repos.mutes.get(CHAT)).toBe(now + 1440 * 60_000);
    expect(gw.sentText()).toContain('1440 мин');
  });
});

describe('Мьют чата', () => {
  it('!mute 5 закрывает чат с таймером', async () => {
    await router.dispatch(msg('!mute 5', ADMIN), true, null);
    expect(gw.announcementCalls).toEqual([{ chatJid: CHAT, value: true }]);
    expect(repos.mutes.get(CHAT)).toBe(now + 5 * 60_000);
    expect(gw.sentText()).toContain('🔇');
  });

  it('!mute без аргумента — 5 минут по умолчанию', async () => {
    await router.dispatch(msg('!mute', ADMIN), true, null);
    expect(repos.mutes.get(CHAT)).toBe(now + 5 * 60_000);
  });

  it('!mute 0 — без таймера (явное предупреждение об отсутствии авто-открытия)', async () => {
    await router.dispatch(msg('!mute 0', ADMIN), true, null);
    expect(gw.announcementCalls).toEqual([{ chatJid: CHAT, value: true }]);
    expect(repos.mutes.get(CHAT)).toBeNull();
    expect(gw.sentText()).toContain('БЕЗ ТАЙМЕРА');
    expect(gw.sentText()).toContain('НЕ откроется');
  });

  it('!mute с мусором — подсказка', async () => {
    await router.dispatch(msg('!mute навсегда', ADMIN), true, null);
    expect(gw.sentText()).toContain('Укажите длительность');
    expect(gw.announcementCalls).toEqual([]);
  });

  it('!unmute открывает чат', async () => {
    await router.dispatch(msg('!mute 10', ADMIN), true, null);
    await router.dispatch(msg('!unmute', ADMIN), true, null);
    expect(gw.announcementCalls.at(-1)).toEqual({ chatJid: CHAT, value: false });
    expect(repos.mutes.get(CHAT)).toBeNull();
  });
});

describe('Настройки группы', () => {
  it('!antilink on/off переключает настройку', async () => {
    await router.dispatch(msg('!antilink on', ADMIN), true, null);
    expect(repos.chats.get(CHAT).antilink).toBe(true);
    await router.dispatch(msg('!antilink off', ADMIN), true, null);
    expect(repos.chats.get(CHAT).antilink).toBe(false);
  });

  it('!soft on: на лимите варнов не исключает и видно в !settings; !soft off — снова исключает', async () => {
    const warn = () =>
      router.dispatch(msg('!warn @79005554433 флуд', ADMIN), true, rawMention('!warn @79005554433 флуд', [TARGET]));
    await router.dispatch(msg('!soft on', ADMIN), true, null);
    await router.dispatch(msg('!settings', ADMIN), true, null);
    expect(gw.sentText()).toContain('Мягкий режим: вкл');
    for (let i = 0; i < cfg.maxWarns; i++) await warn();
    expect(repos.warns.get(CHAT, TARGET)).toBe(cfg.maxWarns);
    expect(gw.removed).toEqual([]);
    await router.dispatch(msg('!soft off', ADMIN), true, null);
    await warn();
    expect(gw.removed).toEqual([{ chatJid: CHAT, userJid: TARGET }]);
  });

  it('!clear без прав бота — отказ, ничего не удаляем', async () => {
    botAdmin = false;
    await router.dispatch(msg('!clear', ADMIN), true, null);
    expect(gw.sentText()).toContain('мне нужны права администратора');
    expect(gw.deleted).toEqual([]);
  });

  it('!antispam без аргумента показывает состояние', async () => {
    await router.dispatch(msg('!antispam', ADMIN), true, null);
    expect(gw.sentText()).toContain('выключено');
  });

  it('!addword / !words / !delword', async () => {
    await router.dispatch(msg('!addword дурак', ADMIN), true, null);
    expect(repos.badwords.list(CHAT)).toContainEqual({ pattern: 'дурак', isRegex: false });
    await router.dispatch(msg('!words', ADMIN), true, null);
    expect(gw.sentText()).toContain('дурак');
    await router.dispatch(msg('!delword дурак', ADMIN), true, null);
    expect(repos.badwords.list(CHAT)).toEqual([]);
  });

  it('!welcome on + !setwelcome', async () => {
    await router.dispatch(msg('!welcome on', ADMIN), true, null);
    await router.dispatch(msg('!setwelcome Здарова, {user}!', ADMIN), true, null);
    const s = repos.chats.get(CHAT);
    expect(s.welcomeEnabled).toBe(true);
    expect(s.welcomeText).toBe('Здарова, {user}!');
  });

  it('!allow / !allowlist / !disallow', async () => {
    await router.dispatch(msg('!allow GitHub.com', ADMIN), true, null);
    expect(repos.whitelist.list(CHAT)).toEqual(['github.com']);
    await router.dispatch(msg('!allowlist', ADMIN), true, null);
    expect(gw.sentText()).toContain('github.com');
    await router.dispatch(msg('!disallow github.com', ADMIN), true, null);
    expect(repos.whitelist.list(CHAT)).toEqual([]);
  });

  it('!settings показывает сводку', async () => {
    repos.chats.setToggle(CHAT, 'antilink', true);
    await router.dispatch(msg('!settings', ADMIN), true, null);
    expect(gw.sentText()).toContain('Настройки группы');
    expect(gw.sentText()).toContain('Анти-ссылки: вкл');
  });
});
