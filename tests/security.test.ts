import { chmodSync, mkdtempSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AnnouncementEngine } from '../src/announcements/engine.js';
import { loadConfig } from '../src/config.js';
import { createDb, createRepos, type DB, type Repos } from '../src/db/index.js';
import { EventBus } from '../src/db/events.js';
import { analyzeLinks, parseWhitelistDomain } from '../src/filters/linkFilter.js';
import { buildWordMatcher } from '../src/filters/wordMatcher.js';
import { restrictFileAccess } from '../src/fsPerms.js';
import { FaqHandler, looksLikeQuestion } from '../src/handlers/faq.js';
import { WarnService } from '../src/handlers/warnService.js';
import { Cooldown } from '../src/middlewares/cooldown.js';
import { MuteScheduler } from '../src/middlewares/muteScheduler.js';
import { GroupMetadataCache } from '../src/wa/metadataCache.js';
import { BaileysChatRoles } from '../src/wa/roles.js';
import { BotStatus } from '../src/wa/status.js';
import { SessionManager } from '../src/web/auth.js';
import { buildDashboard } from '../src/web/server.js';
import { FakeGateway, silentLogger } from './fakes.js';

const CHAT = '12345@g.us';
const USER = '79001112233@s.whatsapp.net';
const PASSWORD = 'test-secret';

let db: DB;
let repos: Repos;
let gw: FakeGateway;

beforeEach(() => {
  db = createDb(':memory:');
  repos = createRepos(db);
  gw = new FakeGateway();
});

describe('Анти-ссылки: обходы', () => {
  const allowed = new Set(['github.com']);
  it.each(['https://evil.com\\@github.com', 'evil\u200b.com', 'evil。com', 'https://github.com@evil.com'])(
    '%j ловится',
    (text) => expect(analyzeLinks(text, allowed).violatingHosts).toEqual(['evil.com']),
  );

  it('домен для белого списка: ссылка → домен, голый TLD и мусор — отказ', () => {
    expect(parseWhitelistDomain('https://www.GitHub.com/foo')).toBe('github.com');
    expect(parseWhitelistDomain('пример.рф')).toBe('пример.рф');
    for (const bad of ['com', '', '.', '*.com', 'a b.com']) expect(parseWhitelistDomain(bad)).toBeNull();
  });
});

describe('Отказ в обслуживании', () => {
  it('катастрофическая регулярка прерывается, остальные паттерны работают', () => {
    const timedOut: string[] = [];
    const m = buildWordMatcher(
      [{ pattern: '(a+)+$', isRegex: true }, { pattern: 'b!', isRegex: true }],
      (p) => timedOut.push(p),
    );
    expect(m.test(`${'a'.repeat(40)}b!`)).toBe('b!');
    expect(timedOut).toEqual(['(a+)+$']);
  });

  it('огромный !ask не подвешивает бота', () => {
    for (let i = 0; i < 10; i++) repos.faq.add(CHAT, 'как вступить в группу '.repeat(13), 'ответ');
    const faq = new FaqHandler({ repos, gateway: gw, config: loadConfig({}), logger: silentLogger() });
    const started = Date.now();
    faq.ask(CHAT, 'аб вг '.repeat(10_000));
    expect(Date.now() - started).toBeLessThan(2_000); // без лимита — около 9 секунд
  });

  it('Cooldown выбрасывает истёкшие ключи', () => {
    const c = new Cooldown(100, 10);
    for (let i = 0; i < 10; i++) c.ready(`k${i}`, 0);
    c.ready('new', 1_000);
    expect(c.size).toBe(1);
  });
});

describe('Надёжность', () => {
  it('русский вопрос без «?» распознаётся', () => {
    expect(looksLikeQuestion('как вступить в группу')).toBe(true);
    expect(looksLikeQuestion('какао сегодня вкусное')).toBe(false);
  });

  it('сбой БД на одном варне не блокирует следующие', async () => {
    const warns = new WarnService({ repos, gateway: gw, config: loadConfig({}), logger: silentLogger() });
    const add = repos.warns.add.bind(repos.warns);
    repos.warns.add = () => {
      throw new Error('disk full');
    };
    const failed = warns.applyWarn(CHAT, USER, 'x', null);
    const queued = failed.catch(() => {
      repos.warns.add = add;
      return warns.applyWarn(CHAT, USER, 'y', null);
    });
    await expect(failed).rejects.toThrow('disk full');
    await expect(queued).resolves.toMatchObject({ count: 1 });
    await new Promise((r) => setTimeout(r, 0));
    expect((warns as unknown as { locks: Map<string, unknown> }).locks.size).toBe(0);
  });

  it('варны на номер и на LID одного человека складываются и приводят к кику', async () => {
    const lid = '1029384756@lid';
    repos.warns.add(CHAT, USER, null, 'a'); // пара ещё неизвестна
    repos.warns.add(CHAT, lid, null, 'b');
    repos.lidMappings.upsert(lid, USER);
    expect(repos.warns.get(CHAT, USER)).toBe(2);
    expect(repos.warns.listByChat(CHAT)).toMatchObject([{ count: 2 }]);
    expect(repos.warns.history(CHAT, lid)).toHaveLength(2);
    expect(repos.warns.remove(CHAT, lid)).toBe(1);
    expect(repos.warns.add(CHAT, USER, null, 'c')).toBe(2);

    const warns = new WarnService({ repos, gateway: gw, config: loadConfig({}), logger: silentLogger() });
    expect(await warns.applyWarn(CHAT, lid, 'd', null)).toMatchObject({ count: 3, kicked: true });
    expect(repos.warns.get(CHAT, USER)).toBe(0);
    expect(repos.warns.listByChat(CHAT)).toEqual([]);
  });

  it('мьют, истёкший при обрыве связи (428), не теряется', async () => {
    repos.mutes.set(CHAT, 1);
    const s = new MuteScheduler({
      mutes: repos.mutes,
      logger: silentLogger(),
      gateway: {
        setAnnouncement: async () => {
          throw Object.assign(new Error('Connection Closed'), { output: { statusCode: 428 } });
        },
      },
    });
    await s.checkOnce();
    expect(repos.mutes.get(CHAT)).toBe(1);
  });

  it('сбой метаданных не кладёт в общий с Baileys кэш пустую группу', async () => {
    const cache = new GroupMetadataCache();
    const roles = new BaileysChatRoles({
      cache,
      logger: silentLogger(),
      identity: { isSelf: () => false },
      fetchMetadata: async () => {
        throw new Error('timeout');
      },
    });
    expect(await roles.isGroupAdmin(CHAT, USER)).toBe(false);
    expect(cache.getFresh(CHAT)).toBeUndefined();
  });

  it('повреждённый список адресатов не превращается в «всем группам»', () => {
    const id = repos.announcements.create({
      content: 'x', targetJids: [CHAT], mentionAll: false, pinMessage: false, schedule: null,
    });
    db.prepare("UPDATE announcements SET target_jids = '[oops' WHERE id = ?").run(id);
    expect(repos.announcements.get(id)!.targetJids).toEqual([]);
  });

  it('параллельные тики не отправляют объявление дважды', async () => {
    const engine = new AnnouncementEngine({ repos, gateway: gw, logger: silentLogger() });
    repos.announcements.create({
      content: 'x', targetJids: [CHAT], mentionAll: false, pinMessage: false, schedule: null,
    });
    await Promise.all([engine.tick(), engine.tick()]);
    expect(gw.sent).toHaveLength(1);
  });

  it.skipIf(process.platform === 'win32')('каталог сессии и база закрыты от других пользователей', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wamod-'));
    const umask = process.umask();
    try {
      const auth = join(dir, 'auth');
      const file = join(dir, 'bot.db');
      mkdirSync(auth);
      chmodSync(auth, 0o755);
      writeFileSync(file, '');
      chmodSync(file, 0o644);
      restrictFileAccess(auth, file);
      writeFileSync(join(auth, 'creds.json'), '{}');
      expect(statSync(auth).mode & 0o777).toBe(0o700);
      expect(statSync(file).mode & 0o777).toBe(0o600);
      expect(statSync(join(auth, 'creds.json')).mode & 0o777).toBe(0o600);
    } finally {
      process.umask(umask);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Веб-панель', () => {
  let app: FastifyInstance;
  let cookie: string;

  const build = (password: string): FastifyInstance =>
    buildDashboard({
      repos,
      config: loadConfig({ DASHBOARD_PASSWORD: password }),
      logger: silentLogger(),
      status: new BotStatus(),
      bus: new EventBus(),
      gateway: gw,
      engine: new AnnouncementEngine({ repos, gateway: gw, logger: silentLogger() }),
    });
  const post = (url: string, payload: object, headers: Record<string, string> = {}) =>
    app.inject({ method: 'POST', url, payload, headers: { cookie, ...headers } });

  beforeEach(async () => {
    app = build(PASSWORD);
    cookie = '';
    const res = await post('/api/login', { password: PASSWORD });
    cookie = String(res.headers['set-cookie']).split(';')[0]!;
  });
  afterEach(() => app.close());

  it('короткий пароль — панель не стартует', () => {
    expect(() => build('1234567')).toThrow(/короткий/);
  });

  it('выход отзывает сессию на сервере', async () => {
    const me = () => app.inject({ method: 'GET', url: '/api/me', headers: { cookie } });
    expect((await me()).statusCode).toBe(200);
    await post('/api/logout', {});
    expect((await me()).statusCode).toBe(401);
  });

  it('сессия истекает через неделю', () => {
    let now = 0;
    const s = new SessionManager(PASSWORD, () => now);
    const token = s.issue();
    now = 7 * 24 * 3600 * 1000 - 1;
    expect(s.verify(token)).toBe(true);
    now++;
    expect(s.verify(token)).toBe(false);
  });

  it('кука получает Secure только за HTTPS-прокси', async () => {
    const plain = await post('/api/login', { password: PASSWORD });
    expect(plain.headers['set-cookie']).not.toContain('Secure');
    const tls = await post('/api/login', { password: PASSWORD }, { 'x-forwarded-proto': 'https' });
    expect(tls.headers['set-cookie']).toContain('Secure');
  });

  it('защитные заголовки есть на странице и в API', async () => {
    for (const url of ['/', '/api/me']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.headers['content-security-policy']).toMatch(/script-src 'sha256-.+frame-ancestors 'none'/);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['cache-control']).toBe('no-store');
    }
  });

  it('изменяющий запрос с другого источника отклоняется', async () => {
    const url = `/api/groups/${CHAT}/toggle`;
    const body = { key: 'antilink', value: true };
    for (const site of ['cross-site', 'same-site']) {
      expect((await post(url, body, { 'sec-fetch-site': site })).statusCode).toBe(403);
    }
    expect(repos.chats.get(CHAT).antilink).toBe(false);
    expect((await post(url, body, { 'sec-fetch-site': 'same-origin' })).statusCode).toBe(200);
  });

  it('некорректные группа, адресаты, регулярка и домен — 400', async () => {
    expect((await post(`/api/groups/${encodeURIComponent(USER)}/toggle`, { key: 'antilink', value: true })).json()).toEqual({ error: 'bad_jid' });
    for (const targets of [[USER], [42], ['']]) {
      expect((await post('/api/announcements', { content: 'x', targets })).json()).toEqual({ error: 'bad_targets' });
    }
    expect((await post(`/api/groups/${CHAT}/words/add`, { pattern: '(', isRegex: true })).json()).toEqual({ error: 'bad_regex' });
    expect((await post(`/api/groups/${CHAT}/whitelist/add`, { domain: 'com' })).json()).toEqual({ error: 'bad_domain' });
    expect(gw.sent).toEqual([]);
  });

  it('внутренняя ошибка не раскрывает подробностей', async () => {
    repos.chats.listKnown = () => {
      throw new Error('SQLITE_CORRUPT /home/secret/path');
    };
    const res = await app.inject({ method: 'GET', url: '/api/groups', headers: { cookie } });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: 'internal_error' });
  });

  it('resume отправленного разового не ставит его на повторную рассылку', async () => {
    const { id } = (await post('/api/announcements', { content: 'x', targets: [CHAT] })).json();
    await post(`/api/announcements/${id}/pause`, {});
    await post(`/api/announcements/${id}/resume`, {});
    expect(repos.announcements.get(id)!.status).toBe('sent');
  });
});
