import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { AnnouncementEngine } from '../src/announcements/engine.js';
import { loadConfig, type AppConfig } from '../src/config.js';
import { createDb, createRepos, type Repos, type DB } from '../src/db/index.js';
import { EventBus } from '../src/db/events.js';
import { BotStatus } from '../src/wa/status.js';
import { buildDashboard } from '../src/web/server.js';
import { FakeGateway, silentLogger } from './fakes.js';

const CHAT = '12345@g.us';
const USER = '79001112233@s.whatsapp.net';
const PASSWORD = 'test-secret';

let db: DB;
let repos: Repos;
let app: FastifyInstance;
let gw: FakeGateway;
let bus: EventBus;
let status: BotStatus;
let cfg: AppConfig;

function cookieFrom(setCookie: string | string[] | undefined): string {
  const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  return (raw ?? '').split(';')[0] ?? '';
}

async function login(): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/login',
    payload: { password: PASSWORD },
  });
  expect(res.statusCode).toBe(200);
  return cookieFrom(res.headers['set-cookie']);
}

beforeEach(async () => {
  db = createDb(':memory:');
  bus = new EventBus();
  repos = createRepos(db, bus);
  gw = new FakeGateway();
  status = new BotStatus();
  cfg = loadConfig({
    DASHBOARD_PASSWORD: PASSWORD,
    DASHBOARD_HOST: '127.0.0.1',
    // Порт не задаём: тесты идут через app.inject без реального listen,
    // а дефолт (3456) валиден. DASHBOARD_PORT='0' — невалиден по envInt (>= 1).
    LINK_WHITELIST: 'wikipedia.org',
  });
  app = buildDashboard({
    repos,
    config: cfg,
    logger: silentLogger(),
    status,
    bus,
    gateway: gw,
    engine: new AnnouncementEngine({ repos, gateway: gw, logger: silentLogger() }),
    onReconnect: () => undefined,
  });
  await app.ready();
});

afterEach(async () => {
  await app.close();
  db.close();
});

describe('Авторизация', () => {
  it('без куки API закрыто (401), страница открыта', async () => {
    const api = await app.inject({ method: 'GET', url: '/api/groups' });
    expect(api.statusCode).toBe(401);
    const page = await app.inject({ method: 'GET', url: '/' });
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');
    expect(page.body).toContain('WA Moderator');
  });

  it('страница содержит правило [hidden] (иначе display:flex перебивает hidden у оверлея входа)', async () => {
    const page = await app.inject({ method: 'GET', url: '/' });
    // Регрессия: #loginOverlay { display:flex } перебивал атрибут hidden,
    // и окно входа не скрывалось после успешного логина.
    expect(page.body).toContain('[hidden] { display: none !important; }');
    expect(page.body).toContain('id="loginOverlay" hidden');
  });

  it('неверный пароль — 401; верный — кука и доступ', async () => {
    const bad = await app.inject({ method: 'POST', url: '/api/login', payload: { password: 'неверно' } });
    expect(bad.statusCode).toBe(401);

    const cookie = await login();
    expect(cookie).toContain('wamod_session=');
    const ok = await app.inject({ method: 'GET', url: '/api/groups', headers: { cookie } });
    expect(ok.statusCode).toBe(200);
  });

  it('подделанная кука не проходит', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/groups',
      headers: { cookie: 'wamod_session=1234567890.0000000000deadbeef' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('percent-encoded путь не обходит авторизацию (/%61pi/groups → 401)', async () => {
    const res = await app.inject({ method: 'GET', url: '/%61pi/groups' });
    expect(res.statusCode).toBe(401);
    // и на изменяющем эндпоинте
    const res2 = await app.inject({
      method: 'POST',
      url: `/%61pi/groups/${encodeURIComponent(CHAT)}/toggle`,
      payload: { key: 'antilink', value: true },
    });
    expect(res2.statusCode).toBe(401);
    expect(repos.chats.get(CHAT).antilink).toBe(false);
  });

  it('дефолтный/пустой пароль запрещает сборку панели (fail-closed)', () => {
    const badCfg = loadConfig({ DASHBOARD_PASSWORD: 'admin' });
    expect(() =>
      buildDashboard({ repos, config: badCfg, logger: silentLogger(), status, bus, gateway: null }),
    ).toThrow(/DASHBOARD_PASSWORD/);
    const emptyCfg = loadConfig({ DASHBOARD_PASSWORD: '' });
    expect(emptyCfg.dashboardPassword).toBe('admin'); // envStr пустое → дефолт
  });

  it('после logout кука сброшена', async () => {
    const cookie = await login();
    const res = await app.inject({ method: 'POST', url: '/api/logout', headers: { cookie } });
    expect(res.headers['set-cookie']).toContain('Max-Age=0');
  });
});

describe('Статус бота', () => {
  it('отдаёт состояние и QR (data URL), если он есть', async () => {
    status.setQr('2@abc123testqr');
    const cookie = await login();
    const res = await app.inject({ method: 'GET', url: '/api/status', headers: { cookie } });
    const body = res.json();
    expect(body.state).toBe('connecting');
    expect(body.qrDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(body.canReconnect).toBe(true);
  });

  it('online: номер бота, QR очищен', async () => {
    status.setOnline({ id: '77000000000:1@s.whatsapp.net', name: 'Модератор' });
    const cookie = await login();
    const res = await app.inject({ method: 'GET', url: '/api/status', headers: { cookie } });
    const body = res.json();
    expect(body.state).toBe('online');
    expect(body.user.id).toBe('77000000000:1@s.whatsapp.net');
    expect(body.qrDataUrl).toBeNull();
  });

  it('переподключение вызывает onReconnect', async () => {
    let called = 0;
    await app.close();
    app = buildDashboard({
      repos, config: cfg, logger: silentLogger(), status, bus,
      gateway: gw, onReconnect: () => { called++; },
    });
    await app.ready();
    const cookie = await login();
    const res = await app.inject({ method: 'POST', url: '/api/reconnect', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(called).toBe(1);
  });
});

describe('Группы и настройки', () => {
  it('список групп собирается из всех таблиц', async () => {
    repos.chats.setToggle(CHAT, 'antilink', true);
    repos.warns.add(CHAT, USER, null, 'x');
    const cookie = await login();
    const res = await app.inject({ method: 'GET', url: '/api/groups', headers: { cookie } });
    const groups = res.json();
    expect(groups).toHaveLength(1);
    expect(groups[0].jid).toBe(CHAT);
    expect(groups[0].settings.antilink).toBe(true);
    expect(groups[0].violators).toBe(1);
  });

  it('переключатель правила сохраняется и логируется', async () => {
    const cookie = await login();
    const res = await app.inject({
      method: 'POST',
      url: `/api/groups/${encodeURIComponent(CHAT)}/toggle`,
      headers: { cookie },
      payload: { key: 'antispam', value: true },
    });
    expect(res.statusCode).toBe(200);
    expect(repos.chats.get(CHAT).antispam).toBe(true);
    expect(repos.adminLog.latest(1)[0]).toMatchObject({ kind: 'settings' });
  });

  it('невалидный ключ переключателя — 400', async () => {
    const cookie = await login();
    const res = await app.inject({
      method: 'POST',
      url: `/api/groups/${encodeURIComponent(CHAT)}/toggle`,
      headers: { cookie },
      payload: { key: 'dropTable', value: true },
    });
    expect(res.statusCode).toBe(400);
  });

  it('текст приветствия: валидация и сохранение', async () => {
    const cookie = await login();
    const bad = await app.inject({
      method: 'POST',
      url: `/api/groups/${encodeURIComponent(CHAT)}/welcome-text`,
      headers: { cookie },
      payload: { text: '' },
    });
    expect(bad.statusCode).toBe(400);
    const ok = await app.inject({
      method: 'POST',
      url: `/api/groups/${encodeURIComponent(CHAT)}/welcome-text`,
      headers: { cookie },
      payload: { text: 'Йо, {user}!' },
    });
    expect(ok.statusCode).toBe(200);
    expect(repos.chats.get(CHAT).welcomeText).toBe('Йо, {user}!');
  });
});

describe('Стоп-слова и белый список', () => {
  it('добавление/список/удаление стоп-слова', async () => {
    const cookie = await login();
    await app.inject({
      method: 'POST', url: `/api/groups/${encodeURIComponent(CHAT)}/words/add`,
      headers: { cookie }, payload: { pattern: 'дурак' },
    });
    let words = (await app.inject({
      method: 'GET', url: `/api/groups/${encodeURIComponent(CHAT)}/words`, headers: { cookie },
    })).json();
    expect(words).toEqual([{ pattern: 'дурак', isRegex: false }]);

    await app.inject({
      method: 'POST', url: `/api/groups/${encodeURIComponent(CHAT)}/words/remove`,
      headers: { cookie }, payload: { pattern: 'дурак' },
    });
    words = (await app.inject({
      method: 'GET', url: `/api/groups/${encodeURIComponent(CHAT)}/words`, headers: { cookie },
    })).json();
    expect(words).toEqual([]);
  });

  it('пустое слово — 400', async () => {
    const cookie = await login();
    const res = await app.inject({
      method: 'POST', url: `/api/groups/${encodeURIComponent(CHAT)}/words/add`,
      headers: { cookie }, payload: { pattern: '   ' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('whitelist: add/remove и глобальный список из конфига', async () => {
    const cookie = await login();
    await app.inject({
      method: 'POST', url: `/api/groups/${encodeURIComponent(CHAT)}/whitelist/add`,
      headers: { cookie }, payload: { domain: 'GitHub.com' },
    });
    const res = (await app.inject({
      method: 'GET', url: `/api/groups/${encodeURIComponent(CHAT)}/whitelist`, headers: { cookie },
    })).json();
    expect(res.chat).toEqual(['github.com']);
    expect(res.global).toEqual(['wikipedia.org']);
    await app.inject({
      method: 'POST', url: `/api/groups/${encodeURIComponent(CHAT)}/whitelist/remove`,
      headers: { cookie }, payload: { domain: 'github.com' },
    });
    expect(repos.whitelist.list(CHAT)).toEqual([]);
  });
});

describe('Нарушители', () => {
  beforeEach(() => {
    repos.warns.add(CHAT, USER, null, 'спам');
    repos.warns.add(CHAT, USER, null, 'ссылка');
  });

  it('таблица варнов по группе', async () => {
    const cookie = await login();
    const res = (await app.inject({
      method: 'GET', url: `/api/groups/${encodeURIComponent(CHAT)}/warns`, headers: { cookie },
    })).json();
    expect(res.maxWarns).toBe(3);
    expect(res.users).toEqual([
      expect.objectContaining({ userJid: USER, count: 2 }),
    ]);
  });

  it('unwarn снимает один варн', async () => {
    const cookie = await login();
    const res = await app.inject({
      method: 'POST', url: `/api/groups/${encodeURIComponent(CHAT)}/unwarn`,
      headers: { cookie }, payload: { userJid: USER },
    });
    expect(res.json().left).toBe(1);
    expect(repos.warns.get(CHAT, USER)).toBe(1);
  });

  it('kick: исключает, сбрасывает варны, пишет в журнал', async () => {
    const cookie = await login();
    const res = await app.inject({
      method: 'POST', url: `/api/groups/${encodeURIComponent(CHAT)}/kick`,
      headers: { cookie }, payload: { userJid: USER },
    });
    expect(res.statusCode).toBe(200);
    expect(gw.removed).toEqual([{ chatJid: CHAT, userJid: USER }]);
    expect(repos.warns.get(CHAT, USER)).toBe(0);
    expect(repos.adminLog.latest(1)[0]).toMatchObject({ kind: 'ban', userJid: USER });
  });

  it('kick без бота (standalone) — 503', async () => {
    await app.close();
    app = buildDashboard({
      repos, config: cfg, logger: silentLogger(), status, bus,
      gateway: null, onReconnect: null,
    });
    await app.ready();
    const cookie = await login();
    const res = await app.inject({
      method: 'POST', url: `/api/groups/${encodeURIComponent(CHAT)}/kick`,
      headers: { cookie }, payload: { userJid: USER },
    });
    expect(res.statusCode).toBe(503);
    const st = (await app.inject({ method: 'GET', url: '/api/status', headers: { cookie } })).json();
    expect(st.canReconnect).toBe(false);
  });
});

describe('Объявления (API панели)', () => {
  it('создание с немедленной отправкой: запись sent, сообщение ушло', async () => {
    const cookie = await login();
    const res = await app.inject({
      method: 'POST', url: '/api/announcements', headers: { cookie },
      payload: { title: 'Новость', content: 'текст', targets: [CHAT], mentionAll: false, pin: false, scheduleInput: null },
    });
    const body = res.json();
    expect(res.statusCode).toBe(200);
    expect(body.sent).toBe(1);
    expect(gw.sent[0]!.text).toContain('Новость');
    expect(repos.announcements.get(body.id)!.status).toBe('sent');
  });

  it('создание по расписанию: active, отправки пока нет', async () => {
    const cookie = await login();
    const res = await app.inject({
      method: 'POST', url: '/api/announcements', headers: { cookie },
      payload: { content: 'ежедневное', targets: 'all', scheduleInput: '09:30 пн,ср,пт' },
    });
    const body = res.json();
    expect(body.sent).toBeNull();
    const row = repos.announcements.get(body.id)!;
    expect(row.status).toBe('active');
    expect(row.schedule).toEqual({ time: '09:30', days: [1, 3, 5] });
    expect(gw.sent).toEqual([]);
  });

  it('битое расписание — 400, запись не создаётся', async () => {
    const cookie = await login();
    const res = await app.inject({
      method: 'POST', url: '/api/announcements', headers: { cookie },
      payload: { content: 'x', targets: 'all', scheduleInput: '25:99' },
    });
    expect(res.statusCode).toBe(400);
    expect(repos.announcements.list()).toEqual([]);
  });

  it('без текста или без целей — 400', async () => {
    const cookie = await login();
    const empty = await app.inject({
      method: 'POST', url: '/api/announcements', headers: { cookie },
      payload: { content: '   ', targets: 'all' },
    });
    expect(empty.statusCode).toBe(400);
    const noTargets = await app.inject({
      method: 'POST', url: '/api/announcements', headers: { cookie },
      payload: { content: 'x', targets: [] },
    });
    expect(noTargets.statusCode).toBe(400);
  });

  it('pause → запись приостановлена; resume разового → снова pending; send — повторная отправка', async () => {
    const cookie = await login();
    const created = (await app.inject({
      method: 'POST', url: '/api/announcements', headers: { cookie },
      payload: { content: 'x', targets: [CHAT], scheduleInput: '10:00' },
    })).json();

    await app.inject({ method: 'POST', url: `/api/announcements/${created.id}/pause`, headers: { cookie } });
    expect(repos.announcements.get(created.id)!.status).toBe('paused');

    await app.inject({ method: 'POST', url: `/api/announcements/${created.id}/resume`, headers: { cookie } });
    expect(repos.announcements.get(created.id)!.status).toBe('active');

    const resent = (await app.inject({
      method: 'POST', url: `/api/announcements/${created.id}/send`, headers: { cookie },
    })).json();
    expect(resent.sent).toBe(1);

    const del = (await app.inject({
      method: 'POST', url: `/api/announcements/${created.id}/delete`, headers: { cookie },
    })).json();
    expect(del.deleted).toBe(true);
    expect(repos.announcements.list()).toEqual([]);
  });

  it('resume регулярного после пропущенного времени ничего не досылает', async () => {
    const cookie = await login();
    const id = repos.announcements.create(
      { content: 'x', targetJids: [CHAT], mentionAll: false, pinMessage: false, schedule: { time: '00:00', days: [] } },
      Math.floor(Date.now() / 1000) - 3 * 86_400,
    );
    await app.inject({ method: 'POST', url: `/api/announcements/${id}/pause`, headers: { cookie } });
    await app.inject({ method: 'POST', url: `/api/announcements/${id}/resume`, headers: { cookie } });
    expect(repos.announcements.get(id)!.status).toBe('active');

    await new AnnouncementEngine({ repos, gateway: gw, logger: silentLogger() }).tick(); // 00:00 сегодня уже прошло
    expect(gw.sent).toEqual([]);
  });

  it('send несуществующего — 404', async () => {
    const cookie = await login();
    const res = await app.inject({ method: 'POST', url: '/api/announcements/777/send', headers: { cookie } });
    expect(res.statusCode).toBe(404);
  });

  it('standalone (без engine): создание и отправка — 503, список работает', async () => {
    await app.close();
    app = buildDashboard({
      repos, config: cfg, logger: silentLogger(), status, bus,
      gateway: null, engine: null, onReconnect: null,
    });
    await app.ready();
    const cookie = await login();
    const create = await app.inject({
      method: 'POST', url: '/api/announcements', headers: { cookie },
      payload: { content: 'x', targets: 'all' },
    });
    expect(create.statusCode).toBe(503);
    const list = await app.inject({ method: 'GET', url: '/api/announcements', headers: { cookie } });
    expect(list.statusCode).toBe(200);
  });
});

describe('FAQ и советы (API панели)', () => {
  it('FAQ: add/list/remove по группе', async () => {
    const cookie = await login();
    const added = (await app.inject({
      method: 'POST', url: `/api/groups/${encodeURIComponent(CHAT)}/faq/add`, headers: { cookie },
      payload: { question: 'Как вступить?', answer: 'По ссылке.' },
    })).json();
    expect(added.ok).toBe(true);

    const list = (await app.inject({
      method: 'GET', url: `/api/groups/${encodeURIComponent(CHAT)}/faq`, headers: { cookie },
    })).json();
    expect(list).toEqual([expect.objectContaining({ question: 'Как вступить?', answer: 'По ссылке.' })]);

    const removed = (await app.inject({
      method: 'POST', url: `/api/groups/${encodeURIComponent(CHAT)}/faq/remove`, headers: { cookie },
      payload: { id: added.id },
    })).json();
    expect(removed.removed).toBe(true);
  });

  it('FAQ: пустой вопрос/ответ — 400', async () => {
    const cookie = await login();
    const res = await app.inject({
      method: 'POST', url: `/api/groups/${encodeURIComponent(CHAT)}/faq/add`, headers: { cookie },
      payload: { question: '  ', answer: 'x' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('советы: анти-линк без белого списка даёт рекомендацию', async () => {
    repos.chats.setToggle(CHAT, 'antilink', true);
    const cookie = await login();
    const res = (await app.inject({ method: 'GET', url: '/api/advice', headers: { cookie } })).json();
    const chat = res.find((g: { chatJid: string }) => g.chatJid === CHAT);
    expect(chat.advice.some((a: { text: string }) => a.text.includes('белый список пуст'))).toBe(true);
  });
});

describe('Журнал и SSE', () => {
  it('latest отдаёт записи, newest first', async () => {
    repos.adminLog.add(CHAT, USER, 'link', 'scam.top');
    repos.adminLog.add(CHAT, USER, 'spam', 'флуд');
    const cookie = await login();
    const rows = (await app.inject({ method: 'GET', url: '/api/logs/latest', headers: { cookie } })).json();
    expect(rows[0].kind).toBe('spam');
    expect(rows[1].kind).toBe('link');
  });

  it('событие в шине попадает в SSE-поток (реальный HTTP-стрим)', async () => {
    // app.inject не работает с hijacked SSE-ответами (стрим не завершается),
    // поэтому слушаем реальный порт и читаем поток через fetch.
    await app.listen({ host: '127.0.0.1', port: 0 });
    const address = app.server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    const base = `http://127.0.0.1:${port}`;

    const loginRes = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: PASSWORD }),
    });
    const cookie = (loginRes.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    expect(cookie).toContain('wamod_session=');

    const res = await fetch(`${base}/api/logs/stream`, { headers: { cookie } });
    expect(res.headers.get('content-type')).toContain('text/event-stream');

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let text = '';
    const readWithTimeout = async (ms: number): Promise<void> => {
      const value = await Promise.race([
        reader.read().then((r) => r.value),
        new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), ms)),
      ]);
      if (value) text += decoder.decode(value, { stream: true });
    };
    try {
      const deadline = Date.now() + 4_000;
      while (Date.now() < deadline && !text.includes('retry:')) await readWithTimeout(500);
      bus.emit({ id: 999, chatJid: CHAT, userJid: USER, kind: 'spam', detail: 'test', createdAt: 1_700_000_000 });
      while (Date.now() < deadline && !text.includes('"kind":"spam"')) await readWithTimeout(500);
    } finally {
      await reader.cancel().catch(() => undefined);
    }
    expect(text).toContain('retry: 3000');
    expect(text).toContain('"kind":"spam"');
  }, 15_000);
});
