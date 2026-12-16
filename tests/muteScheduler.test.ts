import { beforeEach, describe, expect, it } from 'vitest';
import { createDb, createRepos, type Repos } from '../src/db/index.js';
import { MuteScheduler } from '../src/middlewares/muteScheduler.js';
import { FakeGateway, silentLogger } from './fakes.js';

const CHAT = '12345@g.us';

let repos: Repos;
let gw: FakeGateway;
let now: number;
let scheduler: MuteScheduler;

beforeEach(() => {
  repos = createRepos(createDb(':memory:'));
  gw = new FakeGateway();
  now = 1_000_000;
  scheduler = new MuteScheduler({
    mutes: repos.mutes,
    gateway: gw,
    logger: silentLogger(),
    now: () => now,
    sendText: async (chat, text) => gw.sendText(chat, text),
  });
});

describe('MuteScheduler', () => {
  it('mute закрывает чат и сохраняет срок', async () => {
    const until = await scheduler.mute(CHAT, 5);
    expect(until).toBe(now + 5 * 60_000);
    expect(gw.announcementCalls).toEqual([{ chatJid: CHAT, value: true }]);
    expect(repos.mutes.get(CHAT)).toBe(until);
  });

  it('после истечения checkOnce открывает чат и чистит запись', async () => {
    await scheduler.mute(CHAT, 5);
    now += 5 * 60_000 + 1;
    await scheduler.checkOnce();
    expect(gw.announcementCalls).toContainEqual({ chatJid: CHAT, value: false });
    expect(repos.mutes.get(CHAT)).toBeNull();
    expect(gw.sentText()).toContain('снова открыт');
  });

  it('до истечения checkOnce ничего не трогает', async () => {
    await scheduler.mute(CHAT, 5);
    now += 60_000; // прошла минута из пяти
    await scheduler.checkOnce();
    expect(gw.announcementCalls).toEqual([{ chatJid: CHAT, value: true }]); // только закрытие
    expect(repos.mutes.get(CHAT)).not.toBeNull();
  });

  it('unmute открывает немедленно и чистит запись', async () => {
    await scheduler.mute(CHAT, 30);
    await scheduler.unmute(CHAT);
    expect(gw.announcementCalls.at(-1)).toEqual({ chatJid: CHAT, value: false });
    expect(repos.mutes.get(CHAT)).toBeNull();
  });

  it('транзиентная ошибка при снятии: запись ОСТАЁТСЯ (ретрай на следующем тике)', async () => {
    await scheduler.mute(CHAT, 1);
    gw.failAnnouncement = true; // обычный сбой сети
    now += 61_000;
    await scheduler.checkOnce();
    expect(repos.mutes.get(CHAT)).not.toBeNull(); // не потеряли
    // сеть «починилась» — следующий тик снимает мьют
    gw.failAnnouncement = false;
    await scheduler.checkOnce();
    expect(repos.mutes.get(CHAT)).toBeNull();
    expect(gw.announcementCalls.at(-1)).toEqual({ chatJid: CHAT, value: false });
  });

  it('постоянный отказ (бот кикнут / нет прав): запись очищается, не долбим вечно', async () => {
    await scheduler.mute(CHAT, 1);
    class PermGateway extends FakeGateway {
      override async setAnnouncement(): Promise<void> {
        throw new Error('forbidden: not-authorized (403)');
      }
    }
    const perm = new MuteScheduler({
      mutes: repos.mutes,
      gateway: new PermGateway(),
      logger: silentLogger(),
      now: () => now + 61_000,
    });
    await perm.checkOnce();
    expect(repos.mutes.get(CHAT)).toBeNull();
  });

  it('мьюты переживают «перезапуск»: новый планировщик видит запись из БД', async () => {
    await scheduler.mute(CHAT, 5);
    const restarted = new MuteScheduler({
      mutes: repos.mutes,
      gateway: gw,
      logger: silentLogger(),
      now: () => now + 6 * 60_000,
    });
    await restarted.checkOnce();
    expect(repos.mutes.get(CHAT)).toBeNull();
  });
});
