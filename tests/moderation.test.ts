import { beforeEach, describe, expect, it } from 'vitest';
import { loadConfig, type AppConfig } from '../src/config.js';
import { createDb, createRepos, type Repos } from '../src/db/index.js';
import { ModerationHandler, type SenderInfo } from '../src/handlers/moderation.js';
import { WarnService } from '../src/handlers/warnService.js';
import { FloodLimiter } from '../src/middlewares/floodLimiter.js';
import { LinkStrikes } from '../src/middlewares/linkStrikes.js';
import type { InboundMessage } from '../src/ports.js';
import { dayStamp } from '../src/utils.js';
import { FakeGateway, silentLogger } from './fakes.js';

const CHAT = '12345@g.us';
const USER = '79001112233@s.whatsapp.net';

let repos: Repos;
let gw: FakeGateway;
let handler: ModerationHandler;
let linkStrikes: LinkStrikes;
let flood: FloodLimiter;
let cfg: AppConfig;
let now: number;
let seq: number;

const NORMAL: SenderInfo = { isSelf: false, isAdmin: false, botIsAdmin: true };

function mkMsg(text: string, senderJid = USER): InboundMessage {
  return {
    chatJid: CHAT,
    senderJid,
    messageId: `m${++seq}`,
    fromMe: false,
    text,
    timestampMs: now,
  };
}

async function send(text: string, info: SenderInfo = NORMAL, sender = USER): Promise<void> {
  await handler.handle(mkMsg(text, sender), info);
}

beforeEach(() => {
  repos = createRepos(createDb(':memory:'));
  gw = new FakeGateway();
  cfg = loadConfig({ MAX_WARNS: '3', SPAM_MAX_MESSAGES: '5', SPAM_WINDOW_SECONDS: '10' });
  now = 1_700_000_000_000;
  seq = 0;
  linkStrikes = new LinkStrikes(600_000);
  flood = new FloodLimiter(10_000, 60_000);
  handler = new ModerationHandler({
    repos,
    gateway: gw,
    config: cfg,
    logger: silentLogger(),
    linkStrikes,
    floodLimiter: flood,
    warns: new WarnService({ repos, gateway: gw, config: cfg, logger: silentLogger() }),
    now: () => now,
  });
});

describe('ModerationHandler: пропуски', () => {
  it('чистое сообщение никого не трогает, но пишется в статистику', async () => {
    await send('привет всем');
    expect(gw.deleted).toEqual([]);
    expect(gw.sent).toEqual([]);
    const totals = repos.stats.getUserTotals(CHAT, USER);
    expect(totals.messages).toBe(1);
  });

  it('администратор группы не модерируется', async () => {
    repos.badwords.add(CHAT, 'плохоеслово', false);
    await send('плохоеслово', { ...NORMAL, isAdmin: true });
    expect(gw.deleted).toEqual([]);
  });

  it('сообщения самого бота игнорируются полностью (даже статистика)', async () => {
    await send('что угодно', { ...NORMAL, isSelf: true });
    expect(gw.deleted).toEqual([]);
    expect(repos.stats.getUserTotals(CHAT, USER).messages).toBe(0);
  });
});

describe('ModerationHandler: стоп-слова', () => {
  beforeEach(() => repos.badwords.add(CHAT, 'плохоеслово', false));

  it('удаляет сообщение и предупреждает', async () => {
    await send('ты плохоеслово!');
    expect(gw.deleted).toHaveLength(1);
    expect(gw.sentText()).toContain('запрещённое слово');
    expect(repos.stats.getUserTotals(CHAT, USER).deleted).toBe(1);
  });

  it('варнов за слово не выдаёт (только удаление)', async () => {
    await send('плохоеслово');
    expect(repos.warns.get(CHAT, USER)).toBe(0);
  });
});

describe('ModerationHandler: анти-ссылки', () => {
  beforeEach(() => repos.chats.setToggle(CHAT, 'antilink', true));

  it('первая ссылка: удаление + предупреждение в чат, без варна', async () => {
    await send('заходи на scam-click.top');
    expect(gw.deleted).toHaveLength(1);
    expect(gw.sentText()).toContain('ссылки здесь запрещены');
    expect(repos.warns.get(CHAT, USER)).toBe(0);
  });

  it('повторная ссылка: варн', async () => {
    await send('scam-click.top');
    await send('scam-click.top/dругой');
    expect(repos.warns.get(CHAT, USER)).toBe(1);
    expect(gw.sentText()).toContain('предупреждение 1/3');
  });

  it('после варна цикл страйков начинается заново', async () => {
    await send('scam-click.top');
    await send('scam-click.top'); // варн
    await send('scam-click.top'); // снова первый страйк
    expect(repos.warns.get(CHAT, USER)).toBe(1);
    await send('scam-click.top'); // второй страйк → второй варн
    expect(repos.warns.get(CHAT, USER)).toBe(2);
  });

  it('домен из белого списка чата разрешён', async () => {
    repos.whitelist.add(CHAT, 'github.com');
    await send('смотри https://github.com/repo');
    expect(gw.deleted).toEqual([]);
  });

  it('домен из глобального белого списка конфига разрешён', async () => {
    const cfg2 = loadConfig({ LINK_WHITELIST: 'wikipedia.org' });
    const h2 = new ModerationHandler({
      repos,
      gateway: gw,
      config: cfg2,
      logger: silentLogger(),
      linkStrikes,
      floodLimiter: flood,
      warns: new WarnService({ repos, gateway: gw, config: cfg2, logger: silentLogger() }),
      now: () => now,
    });
    await h2.handle(mkMsg('читай wikipedia.org/wiki/Test'), NORMAL);
    expect(gw.deleted).toEqual([]);
  });

  it('три нарушения подряд → кик на 3-м варне', async () => {
    for (let i = 0; i < 6; i++) await send(`scam-click.top/${i}`); // 6 нарушений = 3 варна
    expect(gw.removed).toEqual([{ chatJid: CHAT, userJid: USER }]);
    expect(repos.warns.get(CHAT, USER)).toBe(0);
  });

  it('при выключенном анти-линке ссылки не трогаем', async () => {
    repos.chats.setToggle(CHAT, 'antilink', false);
    await send('scam-click.top');
    expect(gw.deleted).toEqual([]);
  });
});

describe('ModerationHandler: анти-спам', () => {
  beforeEach(() => repos.chats.setToggle(CHAT, 'antispam', true));

  it('5 сообщений ок, 6-е — варн и удаление', async () => {
    for (let i = 0; i < 5; i++) {
      await send(`сообщение ${i}`);
      now += 1_000;
    }
    expect(gw.deleted).toEqual([]);
    await send('лишнее');
    expect(gw.deleted).toHaveLength(1);
    expect(repos.warns.get(CHAT, USER)).toBe(1);
    expect(gw.sentText()).toContain('флуд');
  });

  it('медленные сообщения не триггерят', async () => {
    for (let i = 0; i < 20; i++) {
      await send(`раз в минуту ${i}`);
      now += 60_000;
    }
    expect(gw.deleted).toEqual([]);
  });

  it('после срабатывания счётчик сброшен: серия заново, а не варн на каждое сообщение', async () => {
    for (let i = 0; i < 6; i++) {
      await send(`флуд ${i}`);
      now += 500;
    }
    expect(repos.warns.get(CHAT, USER)).toBe(1);
    // ещё 4 сообщения — только 4/5 окна, второго варна быть не должно
    for (let i = 0; i < 4; i++) {
      await send(`ещё ${i}`);
      now += 500;
    }
    expect(repos.warns.get(CHAT, USER)).toBe(1);
  });
});

describe('ModerationHandler: нет прав админа у бота', () => {
  it('нарушение видно, но удалять нельзя; уведомление — раз в час на чат', async () => {
    repos.badwords.add(CHAT, 'плохоеслово', false);
    const info: SenderInfo = { ...NORMAL, botIsAdmin: false };
    await send('плохоеслово', info);
    await send('плохоеслово', info);
    expect(gw.deleted).toEqual([]);
    const notices = gw.sent.filter((s) => s.text.includes('нет прав администратора'));
    expect(notices).toHaveLength(1);
  });
});

describe('ModerationHandler: приоритет правил', () => {
  it('стоп-слово важнее ссылки: одно сообщение — одно наказание', async () => {
    repos.badwords.add(CHAT, 'плохоеслово', false);
    repos.chats.setToggle(CHAT, 'antilink', true);
    await send('плохоеслово и scam-click.top вместе');
    expect(gw.deleted).toHaveLength(1);
    expect(gw.sentText()).toContain('запрещённое слово');
    expect(linkStrikes.size).toBe(0); // до анти-линка дело не дошло
  });
});

describe('ModerationHandler: статистика', () => {
  it('удалённые сообщения считаются отдельно за сегодня', async () => {
    repos.badwords.add(CHAT, 'плохоеслово', false);
    await send('норм');
    await send('плохоеслово');
    const day = dayStamp(new Date(now));
    const top = repos.stats.top(CHAT, day);
    expect(top[0]).toMatchObject({ userJid: USER, messages: 2, deleted: 1 });
  });
});
