import { beforeEach, describe, expect, it } from 'vitest';
import { loadConfig, type AppConfig } from '../src/config.js';
import { createDb, createRepos, type Repos } from '../src/db/index.js';
import { WarnService } from '../src/handlers/warnService.js';
import { FakeGateway, silentLogger } from './fakes.js';

const CHAT = '12345@g.us';
const USER = '79001112233@s.whatsapp.net';
const ADMIN = '79009998877@s.whatsapp.net';

let repos: Repos;
let gw: FakeGateway;
let svc: WarnService;
let cfg: AppConfig;

beforeEach(() => {
  repos = createRepos(createDb(':memory:'));
  gw = new FakeGateway();
  cfg = loadConfig({ MAX_WARNS: '3' });
  svc = new WarnService({ repos, gateway: gw, config: cfg, logger: silentLogger() });
});

describe('WarnService', () => {
  it('ниже лимита: счётчик растёт, кика нет', async () => {
    const r1 = await svc.applyWarn(CHAT, USER, 'первая', ADMIN);
    expect(r1).toEqual({ count: 1, kicked: false });
    const r2 = await svc.applyWarn(CHAT, USER, 'вторая', ADMIN);
    expect(r2).toEqual({ count: 2, kicked: false });
    expect(gw.removed).toEqual([]);
    expect(gw.sentText()).toContain('1/3');
    expect(gw.sentText()).toContain('2/3');
  });

  it('на лимите: кик, сброс счётчика, уведомление', async () => {
    await svc.applyWarn(CHAT, USER, 'a', null);
    await svc.applyWarn(CHAT, USER, 'b', null);
    const r3 = await svc.applyWarn(CHAT, USER, 'c', null);
    expect(r3.kicked).toBe(true);
    expect(gw.removed).toEqual([{ chatJid: CHAT, userJid: USER }]);
    expect(repos.warns.get(CHAT, USER)).toBe(0); // счётчик сброшен
    expect(gw.sentText()).toContain('3/3');
  });

  it('после кика цикл начинается заново', async () => {
    for (let i = 0; i < 3; i++) await svc.applyWarn(CHAT, USER, 'x', null);
    const r = await svc.applyWarn(CHAT, USER, 'снова', null);
    expect(r).toEqual({ count: 1, kicked: false });
  });

  it('ошибка кика: kicked=false, kickError заполнен, счётчик НЕ сброшен', async () => {
    gw.failRemove = true;
    await svc.applyWarn(CHAT, USER, 'a', null);
    await svc.applyWarn(CHAT, USER, 'b', null);
    const r = await svc.applyWarn(CHAT, USER, 'c', null);
    expect(r.kicked).toBe(false);
    expect(r.kickError).toContain('not-authorized');
    expect(repos.warns.get(CHAT, USER)).toBe(3);
    expect(gw.sentText()).toContain('проверьте, что я администратор');
  });

  it('журнал фиксирует автора варна (null для автоматики)', async () => {
    await svc.applyWarn(CHAT, USER, 'ручной', ADMIN);
    await svc.applyWarn(CHAT, USER, 'авто', null);
    const h = repos.warns.history(CHAT, USER);
    expect(h.map((e) => e.adminJid)).toEqual([null, ADMIN]);
  });

  it('упоминает нарушителя в уведомлении', async () => {
    await svc.applyWarn(CHAT, USER, 'x', null);
    const notice = gw.sent.find((s) => s.text.includes('предупреждение'));
    expect(notice?.mentions).toEqual([USER]);
  });

  it('гонка: параллельные applyWarn сериализуются — кик ровно один раз', async () => {
    const results = await Promise.all([
      svc.applyWarn(CHAT, USER, 'a', null),
      svc.applyWarn(CHAT, USER, 'b', null),
      svc.applyWarn(CHAT, USER, 'c', null),
      svc.applyWarn(CHAT, USER, 'd', null), // 4-й после кика: счётчик сброшен → это снова 1/3
    ]);
    // Три варна по очереди: 1, 2, 3 (кик) — потом четвёртый открывает новый цикл: 1
    expect(results.map((r) => r.count)).toEqual([1, 2, 3, 1]);
    expect(results.map((r) => r.kicked)).toEqual([false, false, true, false]);
    expect(gw.removed).toEqual([{ chatJid: CHAT, userJid: USER }]); // ровно один кик
    expect(repos.warns.get(CHAT, USER)).toBe(1); // новый цикл
  });
});
