import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModerationBot } from '../src/bot.js';
import { loadConfig } from '../src/config.js';
import { createDb, createRepos, type Repos } from '../src/db/index.js';
import { ChatCleaner } from '../src/handlers/chatCleaner.js';
import { WarnService } from '../src/handlers/warnService.js';
import { MessageCache } from '../src/wa/messageCache.js';
import { GroupMetadataCache } from '../src/wa/metadataCache.js';
import type { BaileysSocket } from '../src/wa/socket.js';
import { FakeGateway, silentLogger } from './fakes.js';

const CHAT = '12345@g.us';
const BOT = '77000000000@s.whatsapp.net';
const ADMIN = '79009998877@s.whatsapp.net';
const USER = '79001112233@s.whatsapp.net';
const HOUR = 3_600_000;

let repos: Repos;
beforeEach(() => {
  repos = createRepos(createDb(':memory:'));
});

const log = (messageId: string, sentAt = Date.now(), chatJid = CHAT): void =>
  repos.messageLog.add({ chatJid, messageId, senderJid: USER, fromMe: false, rawKey: { remoteJid: chatJid, id: messageId }, sentAt });

describe('ChatCleaner', () => {
  it('удаляет N последних только в своей группе; старше 60 часов не хранит', async () => {
    const now = Date.now();
    log('old', now - 61 * HOUR);
    log('a', now - 3000);
    log('b', now - 2000);
    log('c', now - 1000);
    log('other', now, '999@g.us');
    const gw = new FakeGateway();
    const cleaner = new ChatCleaner({ repos, gateway: gw, logger: silentLogger(), delayMs: 0 });
    expect(await cleaner.clear(CHAT, 2, ADMIN)).toEqual({ deleted: 2, failed: 0 });
    expect(gw.deleted.map((d) => d.messageId)).toEqual(['c', 'b']);
    expect(await cleaner.clear(CHAT, 300, ADMIN)).toEqual({ deleted: 1, failed: 0 });
    expect(repos.messageLog.latest('999@g.us', 10)).toHaveLength(1);
    expect(repos.adminLog.latest(1)[0]).toMatchObject({ kind: 'clear' });
  });

  it('останавливается после 5 отказов подряд, параллельно не запускается', async () => {
    for (let i = 0; i < 10; i++) log(`m${i}`);
    const gw = new FakeGateway();
    gw.failDelete = true;
    const cleaner = new ChatCleaner({ repos, gateway: gw, logger: silentLogger(), delayMs: 0 });
    const [first, second] = await Promise.all([cleaner.clear(CHAT, 300, ''), cleaner.clear(CHAT, 300, '')]);
    expect(first).toEqual({ deleted: 0, failed: 5 });
    expect(second).toBeNull();
    expect(cleaner.isBusy(CHAT)).toBe(false);
  });
});

describe('!clear в живом боте', () => {
  let ev: EventEmitter;
  let bot: ModerationBot;
  let deletes: { id: string; participant?: string; fromMe?: boolean }[];
  let texts: string[];
  let seq = 0;

  const receive = async (message: unknown, participant: string, id: string, type = 'notify'): Promise<void> => {
    ev.emit('messages.upsert', {
      type,
      messages: [{ key: { remoteJid: CHAT, participant, id, fromMe: false }, message, messageTimestamp: Math.floor(Date.now() / 1000) }],
    });
    await new Promise((r) => setTimeout(r, 20));
  };

  beforeEach(() => {
    ev = new EventEmitter();
    deletes = [];
    texts = [];
    const sock = {
      ev,
      user: { id: BOT },
      sendMessage: async (_jid: string, content: { text?: string; delete?: (typeof deletes)[number] }) => {
        if (content.delete) deletes.push(content.delete);
        if (content.text) texts.push(content.text);
        return { key: { id: `out${++seq}` } };
      },
      groupMetadata: async () => ({ participants: [{ id: BOT, admin: 'admin' }, { id: ADMIN, admin: 'admin' }, { id: USER }] }),
    };
    bot = new ModerationBot({
      sock: sock as unknown as BaileysSocket, repos, config: loadConfig({}), logger: silentLogger(),
      metadataCache: new GroupMetadataCache(), messageCache: new MessageCache(),
    });
    bot.start();
  });
  afterEach(() => bot.stop());

  it('удаляет сообщения и саму команду, реакции и уже удалённое пропускает', async () => {
    await receive({ conversation: 'раз' }, USER, 'u1');
    await receive({ conversation: 'пока бот был офлайн' }, USER, 'u2', 'append');
    await receive({ conversation: 'передумал' }, USER, 'u3');
    await receive({ protocolMessage: { type: 0, key: { id: 'u3' } } }, USER, 'rev');
    await receive({ reactionMessage: { text: '👍' } }, USER, 'react');
    await receive({ conversation: '!clear all' }, ADMIN, 'cmd');
    await vi.waitFor(() => expect(texts.at(-1)).toContain('Удалено сообщений: 2'), { timeout: 4000 });
    expect(deletes.map((d) => d.id).sort()).toEqual(['cmd', 'u1', 'u2']);
    expect(deletes.find((d) => d.id === 'u1')).toMatchObject({ participant: USER });
  });

  it('N ограничивает число удалённых, свои ответы бот тоже удаляет', async () => {
    await receive({ conversation: 'раз' }, USER, 'u1');
    await receive({ conversation: 'два' }, USER, 'u2');
    await bot.gateway.sendText(CHAT, 'ответ бота');
    await receive({ conversation: '!clear 2' }, ADMIN, 'cmd');
    await vi.waitFor(() => expect(texts.at(-1)).toContain('Удалено сообщений: 2'), { timeout: 4000 });
    expect(deletes.map((d) => d.id)).not.toContain('u1');
    expect(deletes).toHaveLength(3);
    expect(deletes.filter((d) => d.fromMe)).toHaveLength(1);
  });

  it('неверный аргумент — подсказка, ничего не удаляем', async () => {
    await receive({ conversation: 'раз' }, USER, 'u1');
    await receive({ conversation: '!clear abc' }, ADMIN, 'cmd');
    expect(texts.at(-1)).toContain('Формат');
    expect(deletes).toEqual([]);
  });

  it('обычному участнику недоступна', async () => {
    await receive({ conversation: 'раз' }, USER, 'u1');
    await receive({ conversation: '!clear all' }, USER, 'cmd');
    expect(deletes).toEqual([]);
  });
});

describe('Мягкий режим', () => {
  it('колонка добавляется в базу, созданную до появления режима', () => {
    const dir = mkdtempSync(join(tmpdir(), 'soft-'));
    const file = join(dir, 'old.db');
    const old = createDb(file);
    old.exec(`ALTER TABLE chats DROP COLUMN soft_mode; INSERT INTO chats (jid, antilink) VALUES ('${CHAT}', 1)`);
    old.close();
    const db = createDb(file);
    expect(createRepos(db).chats.get(CHAT)).toMatchObject({ antilink: true, softMode: false });
    db.close();
    rmSync(dir, { recursive: true });
  });

  it('на лимите варнов не исключает; после выключения — исключает', async () => {
    const gw = new FakeGateway();
    const warns = new WarnService({ repos, gateway: gw, config: loadConfig({}), logger: silentLogger() });
    repos.chats.setToggle(CHAT, 'soft', true);
    for (let i = 0; i < 4; i++) await warns.applyWarn(CHAT, USER, 'ссылка', null);
    expect(gw.removed).toEqual([]);
    expect(gw.sentText()).toContain('мягкий режим');
    repos.chats.setToggle(CHAT, 'soft', false);
    expect(await warns.applyWarn(CHAT, USER, 'ссылка', null)).toMatchObject({ kicked: true });
  });
});
