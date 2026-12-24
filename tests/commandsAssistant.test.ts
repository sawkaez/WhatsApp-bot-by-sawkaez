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
const CHAT2 = '67890@g.us';
const ADMIN = '79009998877@s.whatsapp.net';
const USER = '79001112233@s.whatsapp.net';
const OWNER = '77000000001@s.whatsapp.net';
const BOT = '77000000000@s.whatsapp.net';

let repos: Repos;
let gw: FakeGateway;
let router: CommandRouter;
let cfg: AppConfig;
let seq: number;
let botAdmin: boolean;

const roles: ChatRoles = {
  async isGroupAdmin(_c, u) {
    return u === ADMIN;
  },
  async isBotAdmin() {
    return botAdmin;
  },
};
const identity: BotIdentity = { isSelf: (j) => j === BOT };

function msg(text: string, senderJid = ADMIN): InboundMessage {
  return { chatJid: CHAT, senderJid, messageId: `m${++seq}`, fromMe: false, text, timestampMs: Date.now() };
}

beforeEach(() => {
  repos = createRepos(createDb(':memory:'));
  gw = new FakeGateway();
  cfg = loadConfig({ BOT_OWNER: OWNER });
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
    mutes: new MuteScheduler({ mutes: repos.mutes, gateway: gw, logger }),
    cleaner: new ChatCleaner({ repos, gateway: gw, logger, delayMs: 0 }),
    announcements: new AnnouncementEngine({ repos, gateway: gw, logger }),
    faq: new FaqHandler({ repos, gateway: gw, config: cfg, logger }),
    logger,
  });
});

describe('!announce / !announceall / !tagall', () => {
  it('!announce шлёт в текущую группу и сохраняет запись', async () => {
    await router.dispatch(msg('!announce Завтра выходной'), true, null);
    // В чате два сообщения: само объявление и подтверждение от роутера.
    const announcements = gw.sent.filter((s) => s.text.includes('Завтра выходной'));
    expect(announcements).toHaveLength(1);
    expect(announcements[0]!.chatJid).toBe(CHAT);
    expect(gw.sentText()).toContain('Объявление отправлено');
    expect(repos.announcements.list()[0]!.status).toBe('sent');
  });

  it('!announce без текста — подсказка, ничего не шлём', async () => {
    await router.dispatch(msg('!announce'), true, null);
    expect(gw.sentText()).toContain('Формат');
    expect(gw.sent.filter((s) => s.text.includes('📣'))).toEqual([]);
  });

  it('!announceall владельца шлёт во все известные группы', async () => {
    repos.chats.setToggle(CHAT, 'antilink', true);
    repos.chats.setToggle(CHAT2, 'antispam', true);
    await router.dispatch(msg('!announceall Всем привет', OWNER), true, null);
    const targets = gw.sent.filter((s) => s.text.includes('Всем привет')).map((s) => s.chatJid).sort();
    expect(targets).toEqual([CHAT, CHAT2]);
  });

  it('!announceall админу одной группы недоступна: чужие группы не получают ничего', async () => {
    repos.chats.setToggle(CHAT2, 'antispam', true);
    await router.dispatch(msg('!announceall Всем привет', ADMIN), true, null);
    expect(gw.sentText()).toContain('только владельцу');
    expect(gw.sent.filter((s) => s.text.includes('Всем привет'))).toEqual([]);
    expect(repos.announcements.list()).toEqual([]);
  });

  it('!tagall подставляет mentions всех участников (LID и PN), текст чистый', async () => {
    gw.participants.set(CHAT, ['79001112233@s.whatsapp.net', '1029384756@lid']);
    await router.dispatch(msg('!tagall Собрание в 18:00'), true, null);
    const ann = gw.sent.find((s) => s.text.includes('Собрание'));
    expect(ann).toBeDefined();
    expect(ann!.mentions).toEqual(['79001112233@s.whatsapp.net', '1029384756@lid']);
    expect(ann!.text).not.toContain('@1029384756');
  });

  it('!tagall без текста — дефолтный текст', async () => {
    await router.dispatch(msg('!tagall'), true, null);
    expect(gw.sentText()).toContain('Внимание всем');
  });
});

describe('FAQ-команды', () => {
  it('!addfaq / !faq / !ask / !delfaq — полный цикл', async () => {
    await router.dispatch(msg('!addfaq Как вступить? | По ссылке от админа'), true, null);
    expect(gw.sentText()).toContain('FAQ #1 добавлен');

    await router.dispatch(msg('!faq', USER), true, null);
    expect(gw.sentText()).toContain('Как вступить?');

    await router.dispatch(msg('!ask как мне вступить в группу', USER), true, null);
    expect(gw.sentText()).toContain('По ссылке от админа');

    await router.dispatch(msg('!delfaq 1'), true, null);
    expect(repos.faq.list(CHAT)).toEqual([]);
  });

  it('!addfaq без разделителя — подсказка', async () => {
    await router.dispatch(msg('!addfaq просто текст'), true, null);
    expect(gw.sentText()).toContain('Формат');
    expect(repos.faq.list(CHAT)).toEqual([]);
  });

  it('!ask без совпадения — честный отказ', async () => {
    await router.dispatch(msg('!ask какая завтра погода', USER), true, null);
    expect(gw.sentText()).toContain('Не нашёл подходящего ответа');
  });

  it('!delfaq чужого id — не удаляет', async () => {
    repos.faq.add(CHAT2, 'q', 'a');
    await router.dispatch(msg('!delfaq 1'), true, null);
    expect(repos.faq.list(CHAT2)).toHaveLength(1); // FAQ другой группы не тронут
  });
});

describe('!bot (NLU)', () => {
  it('«включи антиссылки» включает анти-линк', async () => {
    await router.dispatch(msg('!bot включи антиссылки'), true, null);
    expect(repos.chats.get(CHAT).antilink).toBe(true);
    expect(gw.sentText()).toContain('Анти-ссылки включено');
  });

  it('«выключи спам» выключает анти-спам', async () => {
    repos.chats.setToggle(CHAT, 'antispam', true);
    await router.dispatch(msg('!bot выключи спам'), true, null);
    expect(repos.chats.get(CHAT).antispam).toBe(false);
  });

  it('«добавь стоп-слово казино» добавляет слово', async () => {
    await router.dispatch(msg('!bot добавь стоп-слово казино'), true, null);
    expect(repos.badwords.list(CHAT)).toContainEqual({ pattern: 'казино', isRegex: false });
  });

  it('«замуть чат на 10» мьютит на 10 минут (бот админ)', async () => {
    await router.dispatch(msg('!bot замуть чат на 10'), true, null);
    expect(gw.announcementCalls).toEqual([{ chatJid: CHAT, value: true }]);
    expect(repos.mutes.get(CHAT)).not.toBeNull();
  });

  it('«замуть чат» без прав бота — вежливый отказ, без действия', async () => {
    botAdmin = false;
    await router.dispatch(msg('!bot замуть чат'), true, null);
    expect(gw.announcementCalls).toEqual([]);
    expect(gw.sentText()).toContain('права администратора');
  });

  it('«покажи статистику» отдаёт сводку', async () => {
    repos.stats.trackMessage(CHAT, USER, new Date().toISOString().slice(0, 10));
    await router.dispatch(msg('!bot покажи статистику'), true, null);
    expect(gw.sentText()).toContain('Топ чата');
  });

  it('непонятная фраза — честный unknown с примерами', async () => {
    await router.dispatch(msg('!bot расскажи анекдот'), true, null);
    expect(gw.sentText()).toContain('Не понял фразу');
  });

  it('пустая фраза — примеры', async () => {
    await router.dispatch(msg('!bot'), true, null);
    expect(gw.sentText()).toContain('Примеры');
  });
});

describe('!advise', () => {
  it('пустая группа — советы про фильтры и приветствие', async () => {
    await router.dispatch(msg('!advise'), true, null);
    expect(gw.sentText()).toContain('Рекомендации помощника');
    expect(gw.sentText()).toContain('Все фильтры выключены');
  });

  it('настроенная группа — «замечаний нет»', async () => {
    repos.chats.setToggle(CHAT, 'antilink', true);
    repos.chats.setToggle(CHAT, 'antispam', true);
    repos.chats.setToggle(CHAT, 'welcome', true);
    repos.chats.setWelcomeText(CHAT, 'Правила в закрепе, {user}!');
    repos.whitelist.add(CHAT, 'github.com');
    repos.badwords.add(CHAT, 'казино', false);
    await router.dispatch(msg('!advise'), true, null);
    expect(gw.sentText()).toContain('Замечаний нет');
  });
});
