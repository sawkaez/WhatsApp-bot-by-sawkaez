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
const USER_LID = '1029384756@lid'; // тот же USER, но в LID-форме
const OWNER = '77000000001@s.whatsapp.net';
const OWNER_LID = '555666777@lid'; // тот же OWNER, но в LID-форме
const BOT = '77000000000@s.whatsapp.net';
const TARGET = '79005554433@s.whatsapp.net';

let repos: Repos;
let gw: FakeGateway;
let cfg: AppConfig;
let seq: number;
let router: CommandRouter;

const admins = new Set<string>([ADMIN, OTHER_ADMIN]);
const roles: ChatRoles = {
  async isGroupAdmin(_chat, user) {
    return admins.has(user);
  },
  async isBotAdmin() {
    return true;
  },
};
const identity: BotIdentity = { isSelf: (jid) => jid === BOT };

function msg(text: string, senderJid: string): InboundMessage {
  return { chatJid: CHAT, senderJid, messageId: `a${++seq}`, fromMe: false, text, timestampMs: Date.now() };
}

function rawMention(text: string, jids: string[]): unknown {
  return { message: { extendedTextMessage: { text, contextInfo: { mentionedJid: jids } } } };
}

beforeEach(() => {
  repos = createRepos(createDb(':memory:'));
  // Склеиваем пары LID↔PN, чтобы резолвер мог развернуть LID-форму владельца.
  repos.lidMappings.upsert(OWNER_LID, OWNER);
  repos.lidMappings.upsert(USER_LID, USER);
  gw = new FakeGateway();
  cfg = loadConfig({ BOT_OWNER: OWNER, ADMIN_DENIAL_DELETE_SECONDS: '5' });
  seq = 0;
  const logger = silentLogger();
  router = new CommandRouter({
    repos,
    gateway: gw,
    roles,
    identity,
    config: cfg,
    warns: new WarnService({ repos, gateway: gw, config: cfg, logger }),
    mutes: new MuteScheduler({ mutes: repos.mutes, gateway: gw, logger }),
    cleaner: new ChatCleaner({ repos, gateway: gw, logger, delayMs: 0 }),
    announcements: new AnnouncementEngine({ repos, gateway: gw, logger }),
    faq: new FaqHandler({ repos, gateway: gw, config: cfg, logger }),
    logger,
  });
});

/** Все админ-команды с их аргументами и побочным эффектом для проверки блокировки. */
const ADMIN_COMMANDS: { text: string; check: () => void }[] = [
  { text: '!warn @79005554433 спам', check: () => expect(repos.warns.get(CHAT, TARGET)).toBe(0) },
  { text: '!unwarn @79005554433', check: () => expect(gw.sentText()).not.toContain('снято') },
  { text: '!warns @79005554433', check: () => expect(gw.sentText()).not.toContain('предупреждений') },
  { text: '!ban @79005554433', check: () => expect(gw.removed).toEqual([]) },
  { text: '!mute 5', check: () => expect(gw.announcementCalls).toEqual([]) },
  { text: '!unmute', check: () => expect(gw.announcementCalls).toEqual([]) },
  { text: '!clear all', check: () => expect(gw.deleted).toEqual([]) },
  { text: '!soft on', check: () => expect(repos.chats.get(CHAT).softMode).toBe(false) },
  { text: '!antilink on', check: () => expect(repos.chats.get(CHAT).antilink).toBe(false) },
  { text: '!antispam on', check: () => expect(repos.chats.get(CHAT).antispam).toBe(false) },
  { text: '!welcome on', check: () => expect(repos.chats.get(CHAT).welcomeEnabled).toBe(false) },
  { text: '!addword дурак', check: () => expect(repos.badwords.list(CHAT)).toEqual([]) },
  { text: '!delword дурак', check: () => expect(repos.badwords.list(CHAT)).toEqual([]) },
  { text: '!words', check: () => expect(gw.sentText()).not.toContain('Стоп-слова') },
  { text: '!setwelcome Привет, {user}!', check: () => expect(repos.chats.get(CHAT).welcomeText).not.toBe('Привет, {user}!') },
  { text: '!allow github.com', check: () => expect(repos.whitelist.list(CHAT)).toEqual([]) },
  { text: '!disallow github.com', check: () => expect(repos.whitelist.list(CHAT)).toEqual([]) },
  { text: '!allowlist', check: () => expect(gw.sentText()).not.toContain('Белый список') },
  { text: '!settings', check: () => expect(gw.sentText()).not.toContain('Настройки группы') },
  // Новые команды (объявления и помощник)
  { text: '!announce срочное объявление', check: () => {
      expect(gw.sent.filter((s) => s.text.includes('срочное'))).toEqual([]);
      expect(gw.sentText()).not.toContain('Объявление отправлено');
    } },
  { text: '!announceall всем группам', check: () => expect(repos.announcements.list()).toEqual([]) },
  { text: '!tagall внимание', check: () => expect(repos.announcements.list()).toEqual([]) },
  { text: '!addfaq как вступить? | по ссылке', check: () => expect(repos.faq.list(CHAT)).toEqual([]) },
  { text: '!delfaq 1', check: () => expect(repos.faq.list(CHAT)).toEqual([]) },
  { text: '!bot включи антиссылки', check: () => expect(repos.chats.get(CHAT).antilink).toBe(false) },
  { text: '!advise', check: () => expect(gw.sentText()).not.toContain('Рекомендации') },
];

describe('Строгая проверка прав: обычный участник (PN-форма)', () => {
  for (const cmd of ADMIN_COMMANDS) {
    it(`блокирует «${cmd.text}»`, async () => {
      const mentions = cmd.text.match(/@(\d+)/g)?.map((m) => `${m.slice(1)}@s.whatsapp.net`) ?? [];
      const raw = mentions.length > 0 ? rawMention(cmd.text, mentions) : null;
      const handled = await router.dispatch(msg(cmd.text, USER), true, raw);
      expect(handled).toBe(true); // команда распознана, но отклонена
      expect(gw.sentText()).toContain('нет прав администратора'); // короткий отказ
      cmd.check(); // и ничего не применилось
    });
  }
});

describe('Строгая проверка прав: обычный участник в LID-форме', () => {
  it('LID-пользователь не становится админом «по совпадению цифр»', async () => {
    await router.dispatch(msg('!antilink on', USER_LID), true, null);
    expect(gw.sentText()).toContain('нет прав администратора');
    expect(repos.chats.get(CHAT).antilink).toBe(false);
  });

  it('LID-пользователь не может кикнуть', async () => {
    await router.dispatch(msg('!ban @79005554433', USER_LID), true, rawMention('!ban @79005554433', [TARGET]));
    expect(gw.removed).toEqual([]);
  });
});

describe('Владелец бота (BOT_OWNER) — полный доступ', () => {
  it('владелец по PN может вызвать админ-команду, не будучи админом группы', async () => {
    await router.dispatch(msg('!antilink on', OWNER), true, null);
    expect(repos.chats.get(CHAT).antilink).toBe(true);
    expect(gw.sentText()).not.toContain('нет прав администратора');
  });

  it('владелец по LID-форме (через маппинг) тоже допускается', async () => {
    await router.dispatch(msg('!antispam on', OWNER_LID), true, null);
    expect(repos.chats.get(CHAT).antispam).toBe(true);
  });

  it('владелец может кикать', async () => {
    await router.dispatch(msg('!ban @79005554433', OWNER), true, rawMention('!ban @79005554433', [TARGET]));
    expect(gw.removed).toEqual([{ chatJid: CHAT, userJid: TARGET }]);
  });
});

describe('Автоудаление отказа', () => {
  it('сообщение «нет прав» удаляется через заданный TTL', async () => {
    await router.dispatch(msg('!antilink on', USER), true, null);
    const denial = gw.sent.find((s) => s.text.includes('нет прав администратора'));
    expect(denial).toBeDefined();
    // Ждём TTL (5с по конфигу теста) + запас — сообщение должно быть удалено.
    await new Promise((r) => setTimeout(r, 5_500));
    const del = gw.deleted.find((d) => d.fromMe === true);
    expect(del).toBeDefined();
  }, 10_000);
});

describe('Публичные команды остаются доступны всем', () => {
  it('!ping отвечает обычному участнику', async () => {
    await router.dispatch(msg('!ping', USER), true, null);
    expect(gw.sentText()).toContain('Pong');
  });
  it('!help отвечает обычному участнику', async () => {
    await router.dispatch(msg('!help', USER), true, null);
    expect(gw.sentText()).toContain('Бот-модератор');
  });
  it('!stats отвечает обычному участнику', async () => {
    await router.dispatch(msg('!stats', USER), true, null);
    expect(gw.sentText()).toContain('Всего сообщений');
  });
  it('!faq и !ask доступны обычному участнику', async () => {
    repos.faq.add(CHAT, 'Как вступить?', 'По ссылке от админа.');
    await router.dispatch(msg('!faq', USER), true, null);
    expect(gw.sentText()).toContain('Частые вопросы');
    await router.dispatch(msg('!ask как вступить в группу', USER), true, null);
    expect(gw.sentText()).toContain('По ссылке от админа');
  });
});
