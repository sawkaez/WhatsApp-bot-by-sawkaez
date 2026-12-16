import { beforeEach, describe, expect, it } from 'vitest';
import { BaileysGateway, type MinimalGroupSocket } from '../src/wa/adapter.js';
import { BaileysIdentity } from '../src/wa/identity.js';
import { isGroupJid, jidDigits, jidMatch, stripDevice } from '../src/wa/jids.js';
import { GroupMetadataCache } from '../src/wa/metadataCache.js';
import { BaileysChatRoles } from '../src/wa/roles.js';
import { silentLogger } from './fakes.js';

describe('jids', () => {
  it('stripDevice отрезает номер устройства', () => {
    expect(stripDevice('79001234567:12@s.whatsapp.net')).toBe('79001234567@s.whatsapp.net');
    expect(stripDevice('79001234567@s.whatsapp.net')).toBe('79001234567@s.whatsapp.net');
    expect(stripDevice('бездомена')).toBe('бездомена');
  });

  it('jidDigits достаёт цифровую часть', () => {
    expect(jidDigits('79001234567:12@s.whatsapp.net')).toBe('79001234567');
    expect(jidDigits('123456789@lid')).toBe('123456789');
  });

  it('isGroupJid', () => {
    expect(isGroupJid('12036304@g.us')).toBe(true);
    expect(isGroupJid('79001234567@s.whatsapp.net')).toBe(false);
  });

  it('jidMatch: точное совпадение и вариант с устройством', () => {
    expect(jidMatch('7900@s.whatsapp.net', '7900@s.whatsapp.net')).toBe(true);
    expect(jidMatch('7900:5@s.whatsapp.net', '7900@s.whatsapp.net')).toBe(true);
    expect(jidMatch('7900@s.whatsapp.net', '7901@s.whatsapp.net')).toBe(false);
    expect(jidMatch(null, '7900@s.whatsapp.net')).toBe(false);
    expect(jidMatch('a', '')).toBe(false);
  });

  it('PN и LID одного человека НЕ матчатся напрямую (разные идентификаторы)', () => {
    expect(jidMatch('79001234567@s.whatsapp.net', '1029384756@lid')).toBe(false);
  });

  it('кросс-серверное совпадение цифр — НЕ матч (123@lid ≠ 123@s.whatsapp.net)', () => {
    // Цифры у LID и PN — разные пространства; случайное совпадение user-части
    // не должно делать двух разных людей «одним пользователем».
    expect(jidMatch('123456789@lid', '123456789@s.whatsapp.net')).toBe(false);
    expect(jidMatch('123456789:2@lid', '123456789@s.whatsapp.net')).toBe(false);
  });
});

describe('BaileysIdentity', () => {
  it('узнаёт себя по id и lid, включая вариант с устройством', () => {
    const id = new BaileysIdentity({ id: '77000000000:1@s.whatsapp.net', lid: '555777@lid' });
    expect(id.isSelf('77000000000@s.whatsapp.net')).toBe(true);
    expect(id.isSelf('77000000000:9@s.whatsapp.net')).toBe(true);
    expect(id.isSelf('555777@lid')).toBe(true);
  });

  it('узнаёт себя по phoneNumber (поле Contact в v7)', () => {
    const id = new BaileysIdentity({ id: '555777@lid', phoneNumber: '77000000000@s.whatsapp.net' });
    expect(id.isSelf('77000000000@s.whatsapp.net')).toBe(true);
    expect(id.isSelf('77000000000:3@s.whatsapp.net')).toBe(true);
  });

  it('чужих не узнаёт, null — не ошибка', () => {
    const id = new BaileysIdentity({ id: '77000000000@s.whatsapp.net' });
    expect(id.isSelf('79001112233@s.whatsapp.net')).toBe(false);
    expect(id.isSelf(null)).toBe(false);
    expect(id.isSelf(undefined)).toBe(false);
  });

  it('без user-данных — никто не «свой» (безопасное умолчание)', () => {
    const id = new BaileysIdentity(undefined);
    expect(id.knownIds).toEqual([]);
    expect(id.isSelf('77000000000@s.whatsapp.net')).toBe(false);
  });

  it('live-геттер: узнаёт себя, даже если user появился после конструирования (свежая привязка)', () => {
    let user: unknown = undefined; // до сканирования QR user отсутствует
    const id = new BaileysIdentity(() => user);
    expect(id.isSelf('77000000000@s.whatsapp.net')).toBe(false);
    expect(id.knownIds).toEqual([]);
    user = { id: '77000000000:1@s.whatsapp.net', lid: '555777@lid' }; // привязка произошла
    expect(id.isSelf('77000000000@s.whatsapp.net')).toBe(true);
    expect(id.isSelf('555777@lid')).toBe(true);
    expect(id.knownIds).toHaveLength(2);
  });
});

describe('BaileysChatRoles', () => {
  const CHAT = '12345@g.us';
  const identity = new BaileysIdentity({ id: '77000000000@s.whatsapp.net' });

  function metaWith(participants: unknown[]): unknown {
    return { participants };
  }

  let fetchCount: number;
  let metadata: unknown;
  let fetchFails: boolean;
  let roles: BaileysChatRoles;
  let now: number;
  let cache: GroupMetadataCache;

  beforeEach(() => {
    fetchCount = 0;
    fetchFails = false;
    now = 1_000_000;
    cache = new GroupMetadataCache(60_000, () => now);
    metadata = metaWith([
      { id: '79009998877@s.whatsapp.net', admin: 'superadmin' },
      { id: '79001112233@s.whatsapp.net', admin: null },
      { id: '77000000000@s.whatsapp.net', admin: 'admin' },
      // LID-участник, чей номер известен через phoneNumber:
      { id: '1029384756@lid', admin: 'admin', phoneNumber: '79005554433@s.whatsapp.net' },
      // мусорные записи не должны ломать разбор:
      null,
      { admin: 'admin' },
    ]);
    roles = new BaileysChatRoles({
      fetchMetadata: async () => {
        fetchCount++;
        if (fetchFails) throw new Error('network down');
        return metadata;
      },
      identity,
      logger: silentLogger(),
      cache,
    });
  });

  it('админ по id', async () => {
    await expect(roles.isGroupAdmin(CHAT, '79009998877@s.whatsapp.net')).resolves.toBe(true);
    await expect(roles.isGroupAdmin(CHAT, '79001112233@s.whatsapp.net')).resolves.toBe(false);
  });

  it('булевы формы isAdmin/isSuperAdmin (v7) тоже считаются админством', async () => {
    metadata = metaWith([
      { id: '79009998877@s.whatsapp.net', isAdmin: true },
      { id: '79001112233@s.whatsapp.net', isSuperAdmin: true },
      { id: '79005554433@s.whatsapp.net', isAdmin: false },
    ]);
    roles.invalidate();
    await expect(roles.isGroupAdmin(CHAT, '79009998877@s.whatsapp.net')).resolves.toBe(true);
    await expect(roles.isGroupAdmin(CHAT, '79001112233@s.whatsapp.net')).resolves.toBe(true);
    await expect(roles.isGroupAdmin(CHAT, '79005554433@s.whatsapp.net')).resolves.toBe(false);
  });

  it('матчинг по lid-полю участника', async () => {
    metadata = metaWith([
      { id: '79001112233@s.whatsapp.net', admin: 'admin', lid: '1029384756@lid' },
    ]);
    roles.invalidate();
    await expect(roles.isGroupAdmin(CHAT, '1029384756@lid')).resolves.toBe(true);
  });

  it('админ по phoneNumber, когда id — LID', async () => {
    await expect(roles.isGroupAdmin(CHAT, '79005554433@s.whatsapp.net')).resolves.toBe(true);
  });

  it('бот админ, когда его id в списке админов', async () => {
    await expect(roles.isBotAdmin(CHAT)).resolves.toBe(true);
  });

  it('бот не админ, когда его нет в админах', async () => {
    metadata = metaWith([{ id: '79001112233@s.whatsapp.net', admin: 'admin' }]);
    roles.invalidate();
    await expect(roles.isBotAdmin(CHAT)).resolves.toBe(false);
  });

  it('метаданные кэшируются в пределах TTL', async () => {
    await roles.isGroupAdmin(CHAT, '79001112233@s.whatsapp.net');
    await roles.isGroupAdmin(CHAT, '79009998877@s.whatsapp.net');
    await roles.isBotAdmin(CHAT);
    expect(fetchCount).toBe(1);
    now += 61_000;
    await roles.isBotAdmin(CHAT);
    expect(fetchCount).toBe(2);
  });

  it('invalidate заставляет перезапросить', async () => {
    await roles.isBotAdmin(CHAT);
    roles.invalidate(CHAT);
    await roles.isBotAdmin(CHAT);
    expect(fetchCount).toBe(2);
  });

  it('ошибка сети без кэша → безопасное умолчание false', async () => {
    fetchFails = true;
    await expect(roles.isGroupAdmin(CHAT, '79009998877@s.whatsapp.net')).resolves.toBe(false);
    await expect(roles.isBotAdmin(CHAT)).resolves.toBe(false);
  });

  it('ошибка сети с кэшем → отдаём протухший кэш (но не древнее maxStale)', async () => {
    await roles.isBotAdmin(CHAT); // наполнили кэш
    now += 61_000; // протух (TTL 60с), но моложе maxStale (30 мин)
    fetchFails = true;
    await expect(roles.isBotAdmin(CHAT)).resolves.toBe(true);
  });

  it('древний кэш (> maxStale) при сбое НЕ даёт доступ — разжалованный админ не сохраняет права', async () => {
    await roles.isGroupAdmin(CHAT, '79009998877@s.whatsapp.net'); // кэш наполнен, админ
    now += 31 * 60_000; // прошло 31 минута — древнее maxStale
    fetchFails = true;
    // Метаданные недоступны, кэш слишком старый → безопасное умолчание «не админ».
    await expect(roles.isGroupAdmin(CHAT, '79009998877@s.whatsapp.net')).resolves.toBe(false);
  });

  it('после ошибки без кэша не долбим API на каждый запрос', async () => {
    fetchFails = true;
    await roles.isBotAdmin(CHAT);
    await roles.isBotAdmin(CHAT);
    expect(fetchCount).toBe(1);
  });
});

describe('BaileysGateway', () => {
  class FakeSock implements MinimalGroupSocket {
    calls: { method: string; args: unknown[] }[] = [];
    removeResult: unknown = [{ status: '200', jid: 'x@s.whatsapp.net' }];
    async sendMessage(...args: unknown[]): Promise<unknown> {
      this.calls.push({ method: 'sendMessage', args });
      return {};
    }
    async groupMetadata(...args: unknown[]): Promise<unknown> {
      this.calls.push({ method: 'groupMetadata', args });
      return {};
    }
    async groupParticipantsUpdate(...args: unknown[]): Promise<unknown> {
      this.calls.push({ method: 'groupParticipantsUpdate', args });
      return this.removeResult;
    }
    async groupSettingUpdate(...args: unknown[]): Promise<unknown> {
      this.calls.push({ method: 'groupSettingUpdate', args });
      return {};
    }
  }

  let sock: FakeSock;
  let gw: BaileysGateway;

  beforeEach(() => {
    sock = new FakeSock();
    gw = new BaileysGateway(sock, silentLogger());
  });

  it('sendText с упоминаниями', async () => {
    await gw.sendText('c@g.us', 'привет @7900', ['7900@s.whatsapp.net']);
    expect(sock.calls[0]).toEqual({
      method: 'sendMessage',
      args: ['c@g.us', { text: 'привет @7900', mentions: ['7900@s.whatsapp.net'] }],
    });
  });

  it('sendText без упоминаний не шлёт пустой массив', async () => {
    await gw.sendText('c@g.us', 'привет');
    expect(sock.calls[0]!.args[1]).toEqual({ text: 'привет' });
  });

  it('deleteMessage чужого сообщения: ключ с participant и fromMe=false', async () => {
    await gw.deleteMessage('c@g.us', 'MSGID', '7900@s.whatsapp.net', false);
    expect(sock.calls[0]).toEqual({
      method: 'sendMessage',
      args: ['c@g.us', { delete: { remoteJid: 'c@g.us', fromMe: false, id: 'MSGID', participant: '7900@s.whatsapp.net' } }],
    });
  });

  it('deleteMessage с сырым ключом: передаёт его целиком (participantAlt и прочее)', async () => {
    const rawKey = {
      remoteJid: 'c@g.us',
      fromMe: false,
      id: 'MSGID',
      participant: '1029384756@lid',
      participantAlt: '7900@s.whatsapp.net',
      addressingMode: 'lid',
    };
    await gw.deleteMessage('c@g.us', 'MSGID', '1029384756@lid', false, rawKey);
    expect(sock.calls[0]).toEqual({
      method: 'sendMessage',
      args: ['c@g.us', { delete: { ...rawKey } }],
    });
  });

  it('deleteMessage с невалидным сырым ключом: фолбэк на синтезированный', async () => {
    await gw.deleteMessage('c@g.us', 'MSGID', '7900@s.whatsapp.net', false, { garbage: true });
    expect(sock.calls[0]!.args[1]).toEqual({
      delete: { remoteJid: 'c@g.us', fromMe: false, id: 'MSGID', participant: '7900@s.whatsapp.net' },
    });
  });

  it('deleteMessage своего сообщения: participant не нужен', async () => {
    await gw.deleteMessage('c@g.us', 'MSGID', '7700@s.whatsapp.net', true);
    expect(sock.calls[0]!.args[1]).toEqual({
      delete: { remoteJid: 'c@g.us', fromMe: true, id: 'MSGID' },
    });
  });

  it('removeParticipant: действие remove', async () => {
    await gw.removeParticipant('c@g.us', '7900@s.whatsapp.net');
    expect(sock.calls[0]).toEqual({
      method: 'groupParticipantsUpdate',
      args: ['c@g.us', ['7900@s.whatsapp.net'], 'remove'],
    });
  });

  it('removeParticipant: не-200 статус — исключение (тихого отказа нет)', async () => {
    sock.removeResult = [{ status: '403', jid: 'x@s.whatsapp.net' }];
    await expect(gw.removeParticipant('c@g.us', '7900@s.whatsapp.net')).rejects.toThrow('403');
  });

  it('removeParticipant: числовой статус 200 — успех, числовой 403 — ошибка', async () => {
    sock.removeResult = [{ status: 200, jid: 'x@s.whatsapp.net' }];
    await expect(gw.removeParticipant('c@g.us', '7900@s.whatsapp.net')).resolves.toBeUndefined();
    sock.removeResult = [{ status: 403, jid: 'x@s.whatsapp.net' }];
    await expect(gw.removeParticipant('c@g.us', '7900@s.whatsapp.net')).rejects.toThrow('403');
  });

  it('removeParticipant: пустой/неопределённый ответ — не считаем ошибкой', async () => {
    sock.removeResult = undefined;
    await expect(gw.removeParticipant('c@g.us', '7900@s.whatsapp.net')).resolves.toBeUndefined();
  });

  it('setAnnouncement маппится на announcement/not_announcement', async () => {
    await gw.setAnnouncement('c@g.us', true);
    await gw.setAnnouncement('c@g.us', false);
    expect(sock.calls[0]!.args).toEqual(['c@g.us', 'announcement']);
    expect(sock.calls[1]!.args).toEqual(['c@g.us', 'not_announcement']);
  });
});
