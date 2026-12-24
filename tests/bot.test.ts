import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ModerationBot } from '../src/bot.js';
import { loadConfig } from '../src/config.js';
import { createDb, createRepos, type Repos } from '../src/db/index.js';
import { MessageCache } from '../src/wa/messageCache.js';
import { GroupMetadataCache } from '../src/wa/metadataCache.js';
import type { BaileysSocket } from '../src/wa/socket.js';
import { silentLogger } from './fakes.js';

const CHAT = '12345@g.us';
const BOT = '77000000000@s.whatsapp.net';
const ADMIN = '79009998877@s.whatsapp.net';
const USER = '79001112233@s.whatsapp.net';

type Sent = { jid: string; content: { text?: string; delete?: { id: string; participant: string } } };

let ev: EventEmitter;
let sent: Sent[];
let repos: Repos;
let bot: ModerationBot;
let seq = 0;

const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 20));
const texts = (): string => sent.map((s) => s.content.text ?? '').join('\n');
const deletes = (): { id: string; participant: string }[] =>
  sent.flatMap((s) => (s.content.delete ? [s.content.delete] : []));

async function receive(message: unknown, participant = USER, id = `m${++seq}`): Promise<void> {
  ev.emit('messages.upsert', {
    type: 'notify',
    messages: [{ key: { remoteJid: CHAT, participant, id, fromMe: false }, message }],
  });
  await settle();
}

beforeEach(() => {
  ev = new EventEmitter();
  sent = [];
  repos = createRepos(createDb(':memory:'));
  repos.chats.setToggle(CHAT, 'antilink', true);
  const sock = {
    ev,
    user: { id: BOT },
    sendMessage: async (jid: string, content: Sent['content']) => {
      sent.push({ jid, content });
      return { key: { id: 'out' } };
    },
    groupMetadata: async () => ({
      participants: [{ id: BOT, admin: 'admin' }, { id: ADMIN, admin: 'admin' }, { id: USER }],
    }),
  };
  bot = new ModerationBot({
    sock: sock as unknown as BaileysSocket,
    repos,
    config: loadConfig({}),
    logger: silentLogger(),
    metadataCache: new GroupMetadataCache(),
    messageCache: new MessageCache(),
  });
  bot.start();
});

afterEach(() => bot.stop());

describe('ModerationBot: обход фильтров', () => {
  it('ссылка внутри публичной команды удаляется, команда не выполняется', async () => {
    await receive({ conversation: '!ping https://evil.top/x' }, USER, 'cmd');
    expect(deletes()).toMatchObject([{ id: 'cmd', participant: USER }]);
    expect(texts()).not.toContain('Pong');
  });

  it('домен сразу после двоеточия в команде тоже удаляется', async () => {
    await receive({ conversation: '!ping сайт:evil.top' }, USER, 'colon');
    expect(deletes()).toMatchObject([{ id: 'colon', participant: USER }]);
    expect(texts()).not.toContain('Pong');
  });

  it('разрешённая ссылка с портом в команде не удаляется', async () => {
    repos.whitelist.add(CHAT, 'good.top');
    await receive({ conversation: '!ping https://good.top:8080/a' });
    expect(texts()).toContain('Pong');
    expect(deletes()).toEqual([]);
  });

  it('обычная команда участника работает', async () => {
    await receive({ conversation: '!ping' });
    expect(texts()).toContain('Pong');
    expect(deletes()).toEqual([]);
  });

  it('команда админа с доменом не модерируется', async () => {
    await receive({ conversation: '!allow evil.top' }, ADMIN);
    expect(repos.whitelist.list(CHAT)).toEqual(['evil.top']);
    expect(deletes()).toEqual([]);
  });

  it('ссылка, вписанная правкой, удаляет исходное сообщение', async () => {
    await receive({ conversation: 'привет' }, USER, 'orig');
    ev.emit('messages.update', [
      {
        key: { remoteJid: CHAT, participant: USER, id: 'orig', fromMe: false },
        update: { message: { editedMessage: { message: { conversation: 'https://evil.top' } } } },
      },
    ]);
    await settle();
    expect(deletes()).toMatchObject([{ id: 'orig', participant: USER }]);
  });

  it.each([
    ['вопросе', { pollCreationMessageV3: { name: 'Заходи на evil.top', options: [{ optionName: 'да' }] } }],
    ['варианте', { pollCreationMessage: { name: 'Куда?', options: [{ optionName: 'https://evil.top' }] } }],
    ['обёртке V4', { pollCreationMessageV4: { message: { pollCreationMessage: { name: 'evil.top' } } } }],
  ])('ссылка в опросе (в %s) удаляется', async (_where, message) => {
    await receive(message, USER, 'poll');
    expect(deletes()).toMatchObject([{ id: 'poll', participant: USER }]);
  });

  it('обычный опрос не трогаем и командой не считаем', async () => {
    await receive({ pollCreationMessageV3: { name: '!ping', options: [{ optionName: 'да' }] } });
    expect(sent).toEqual([]);
  });

  it('служебный конверт правки не обрабатывается как новое сообщение', async () => {
    await receive({ protocolMessage: { key: { id: 'orig' }, editedMessage: { conversation: '!ping' } } });
    expect(sent).toEqual([]);
  });

  it('сообщение, расшифрованное со второй попытки, модерируется', async () => {
    await receive(undefined, USER, 'late'); // заглушка без содержимого
    await receive({ conversation: 'https://evil.top' }, USER, 'late');
    expect(deletes()).toMatchObject([{ id: 'late' }]);
  });
});

describe('ModerationBot: рассылки ждут подключения', () => {
  it('объявление офлайн остаётся pending и уходит один раз после подключения', async () => {
    const { id, result } = await bot.announcements.createAndMaybeSend({
      content: 'новость', targetJids: [CHAT], mentionAll: false, pinMessage: false, schedule: null,
    });
    expect(result).toBeNull();
    expect(sent).toEqual([]);
    ev.emit('connection.update', { connection: 'open' });
    await settle();
    ev.emit('connection.update', { connection: 'open' });
    await settle();
    expect(sent.filter((s) => s.content.text?.includes('новость'))).toHaveLength(1);
    expect(repos.announcements.get(id)!.status).toBe('sent');
  });
});
