import { beforeEach, describe, expect, it } from 'vitest';
import { createDb, createRepos, type Repos } from '../src/db/index.js';
import { GreetingsHandler } from '../src/handlers/greetings.js';
import type { BotIdentity } from '../src/ports.js';
import { FakeGateway, silentLogger } from './fakes.js';

const CHAT = '12345@g.us';
const NEWBIE = '79001112233@s.whatsapp.net';
const NEWBIE2 = '79004445566@s.whatsapp.net';
const BOT = '77000000000@s.whatsapp.net';

let repos: Repos;
let gw: FakeGateway;
let handler: GreetingsHandler;

beforeEach(() => {
  repos = createRepos(createDb(':memory:'));
  gw = new FakeGateway();
  const identity: BotIdentity = { isSelf: (jid) => jid === BOT };
  handler = new GreetingsHandler({ repos, gateway: gw, identity, logger: silentLogger() });
});

describe('GreetingsHandler', () => {
  it('при выключенном welcome ничего не отправляет', async () => {
    await handler.handleJoins(CHAT, [NEWBIE]);
    expect(gw.sent).toEqual([]);
  });

  it('при включённом welcome приветствует с упоминанием', async () => {
    repos.chats.setToggle(CHAT, 'welcome', true);
    await handler.handleJoins(CHAT, [NEWBIE]);
    expect(gw.sent).toHaveLength(1);
    expect(gw.sent[0]!.text).toContain('@79001112233');
    expect(gw.sent[0]!.mentions).toEqual([NEWBIE]);
  });

  it('шаблон {user} подставляется, дефолтный текст содержит его', async () => {
    repos.chats.setToggle(CHAT, 'welcome', true);
    repos.chats.setWelcomeText(CHAT, 'Йо, {user}, читай правила!');
    await handler.handleJoins(CHAT, [NEWBIE]);
    expect(gw.sent[0]!.text).toBe('Йо, @79001112233, читай правила!');
  });

  it('несколько новичков — одно сообщение со всеми упоминаниями', async () => {
    repos.chats.setToggle(CHAT, 'welcome', true);
    repos.chats.setWelcomeText(CHAT, 'Добро пожаловать, {user}!');
    await handler.handleJoins(CHAT, [NEWBIE, NEWBIE2]);
    expect(gw.sent).toHaveLength(1);
    expect(gw.sent[0]!.text).toContain('@79001112233');
    expect(gw.sent[0]!.text).toContain('@79004445566');
    expect(gw.sent[0]!.mentions).toEqual([NEWBIE, NEWBIE2]);
  });

  it('самого бота не приветствуем', async () => {
    repos.chats.setToggle(CHAT, 'welcome', true);
    await handler.handleJoins(CHAT, [BOT]);
    expect(gw.sent).toEqual([]);
    await handler.handleJoins(CHAT, [BOT, NEWBIE]);
    expect(gw.sent).toHaveLength(1);
    expect(gw.sent[0]!.mentions).toEqual([NEWBIE]);
  });

  it('ошибка отправки проглатывается (не роняет обработчик)', async () => {
    repos.chats.setToggle(CHAT, 'welcome', true);
    gw.failSend = true;
    await expect(handler.handleJoins(CHAT, [NEWBIE])).resolves.toBeUndefined();
  });
});
