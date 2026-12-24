import { createHash } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import QRCode from 'qrcode';
import type { Logger } from 'pino';
import type { AppConfig } from '../config.js';
import type { Repos } from '../db/index.js';
import type { EventBus } from '../db/events.js';
import { parseWhitelistDomain } from '../filters/linkFilter.js';
import type { GroupGateway } from '../ports.js';
import type { BotStatus } from '../wa/status.js';
import { buildWordMatcher } from '../filters/wordMatcher.js';
import { SessionManager } from './auth.js';
import { DASHBOARD_HTML } from './page.js';
import { parseSchedule, nextRunAfter } from '../announcements/schedule.js';
import { adviseAll } from '../assistant/advisor.js';

export interface DashboardDeps {
  repos: Repos;
  config: AppConfig;
  logger: Logger;
  status: BotStatus;
  bus: EventBus;
  /** null в standalone-режиме без бота: кик и переподключение недоступны. */
  gateway?: GroupGateway | null;
  /** Переподключение сокета — есть только в живом процессе бота. */
  onReconnect?: (() => void) | null;
  /** Движок рассылок — есть только в живом процессе бота (в standalone создание недоступно). */
  engine?: import('../announcements/engine.js').AnnouncementEngine | null;
}

const TOGGLE_KEYS = ['antilink', 'antispam', 'welcome'] as const;
type ToggleKey = (typeof TOGGLE_KEYS)[number];

function body<T>(req: FastifyRequest): Partial<T> {
  return (req.body ?? {}) as Partial<T>;
}

function unauthorized(reply: FastifyReply): void {
  void reply.code(401).send({ error: 'unauthorized' });
}

const MIN_PASSWORD_LENGTH = 8;

/** JID группы: «12036304@g.us» или старый формат «7900-1600000000@g.us». */
const GROUP_JID_RE = /^[0-9-]{1,64}@g\.us$/;

/** Скрипт страницы разрешаем по хешу: внедрённый через XSS код браузер не выполнит. */
const SCRIPT_HASH = createHash('sha256')
  .update(/<script>([\s\S]*?)<\/script>/.exec(DASHBOARD_HTML)?.[1] ?? '')
  .digest('base64');

const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'none'",
    `script-src 'sha256-${SCRIPT_HASH}'`,
    "style-src 'unsafe-inline'",
    'img-src data:',
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

/** Собирает Fastify-приложение панели. Чистая фабрика — в тестах через app.inject. */
export function buildDashboard(deps: DashboardDeps): FastifyInstance {
  // forceCloseConnections: иначе app.close() при остановке бота будет ждать
  // вечно, пока открыт SSE-стрим живого лога в чьём-то браузере.
  const app = Fastify({ logger: false, forceCloseConnections: true, bodyLimit: 64 * 1024 });

  const password = deps.config.dashboardPassword;
  if (password === '' || password === 'admin') {
    // Fail-closed: панель с дефолтным/пустым паролем не стартует вообще.
    throw new Error(
      'DASHBOARD_PASSWORD не задан или равен дефолтному "admin". Задайте надёжный пароль в .env — панель без него не стартует.',
    );
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `DASHBOARD_PASSWORD слишком короткий: нужно минимум ${MIN_PASSWORD_LENGTH} символов. Панель не стартует.`,
    );
  }
  const sessions = new SessionManager(password);

  // Открытые SSE-стримы: закрываем их при остановке приложения, иначе
  // app.close() будет ждать завершения «бесконечных» соединений живого лога.
  const sseClients = new Set<import('node:http').ServerResponse>();
  app.addHook('onClose', async () => {
    for (const res of sseClients) {
      try {
        res.end();
      } catch {
        /* уже закрыт */
      }
    }
    sseClients.clear();
  });

  // Текст внутренних ошибок наружу не отдаём — он остаётся в логах.
  app.setErrorHandler((err: { statusCode?: number }, req, reply) => {
    const status = err.statusCode ?? 500;
    if (status >= 400 && status < 500) return reply.code(status).send({ error: 'bad_request' });
    deps.logger.error({ err, method: req.method, url: req.url }, 'dashboard request failed');
    return reply.code(500).send({ error: 'internal_error' });
  });

  app.addHook('onRequest', async (req, reply) => {
    void reply.headers(SECURITY_HEADERS);
    // CSRF: SameSite=Strict не спасает от страниц на соседнем порту или поддомене
    // («same-site»), поэтому изменяющие запросы принимаем только со своей страницы.
    const site = req.headers['sec-fetch-site'];
    if (req.method !== 'GET' && req.method !== 'HEAD' && site !== undefined && site !== 'same-origin' && site !== 'none') {
      return reply.code(403).send({ error: 'cross_origin' });
    }
  });

  // Всё под /api закрыто, кроме логина; сама страница открыта (JS покажет форму входа).
  // ВАЖНО: проверяем ДЕКОДИРОВАННЫЙ путь — find-my-way декодирует URI до матчинга,
  // поэтому сырой req.url вида /%61pi/groups обошёл бы проверку префикса (auth bypass).
  app.addHook('onRequest', async (req, reply) => {
    const rawPath = req.url.split('?')[0] ?? '';
    let path = rawPath;
    try {
      path = decodeURIComponent(rawPath);
    } catch {
      return unauthorized(reply); // битое кодирование — не пускаем
    }
    if (!path.startsWith('/api/') || path === '/api/login') return;
    if (!sessions.verifyCookieHeader(req.headers.cookie)) unauthorized(reply);
  });

  app.addHook('preHandler', async (req, reply) => {
    const { jid } = (req.params ?? {}) as { jid?: string };
    if (jid !== undefined && !GROUP_JID_RE.test(jid)) return reply.code(400).send({ error: 'bad_jid' });
  });

  /* ---------- Аутентификация ---------- */

  app.post('/api/login', async (req, reply) => {
    const ip = req.ip;
    if (!sessions.allowLoginAttempt(ip)) {
      return reply.code(429).send({ error: 'too_many_attempts' });
    }
    const { password } = body<{ password: string }>(req);
    if (typeof password !== 'string' || !sessions.verifyPassword(password)) {
      sessions.noteLoginFailure(ip);
      return reply.code(401).send({ error: 'wrong_password' });
    }
    sessions.noteLoginSuccess(ip);
    return reply
      .code(200)
      .header('Set-Cookie', sessions.cookieHeader(req.headers['x-forwarded-proto'] === 'https'))
      .send({ ok: true });
  });

  app.post('/api/logout', async (req, reply) => {
    sessions.revokeCookieHeader(req.headers.cookie);
    return reply.code(200).header('Set-Cookie', sessions.clearCookieHeader()).send({ ok: true });
  });

  app.get('/api/me', async () => ({ ok: true }));

  /* ---------- Статус бота ---------- */

  app.get('/api/status', async () => {
    const snap = deps.status.snapshot();
    let qrDataUrl: string | null = null;
    if (snap.qr) {
      qrDataUrl = await QRCode.toDataURL(snap.qr, { margin: 1, width: 280 });
    }
    return { ...snap, qrDataUrl, canReconnect: deps.onReconnect != null };
  });

  app.post('/api/reconnect', async (_req, reply) => {
    if (!deps.onReconnect) return reply.code(503).send({ error: 'bot_offline' });
    deps.onReconnect();
    return { ok: true };
  });

  /* ---------- Группы и настройки ---------- */

  app.get('/api/groups', async () => {
    const known = deps.repos.chats.listKnown();
    return known.map((g) => ({
      jid: g.jid,
      subject: g.subject,
      mutedUntil: deps.repos.mutes.get(g.jid),
      settings: deps.repos.chats.get(g.jid),
      badwords: deps.repos.badwords.list(g.jid).length,
      whitelist: deps.repos.whitelist.list(g.jid).length,
      violators: deps.repos.warns.listByChat(g.jid).length,
    }));
  });

  app.post('/api/groups/:jid/toggle', async (req, reply) => {
    const { jid } = req.params as { jid: string };
    const b = body<{ key: ToggleKey; value: boolean }>(req);
    if (!TOGGLE_KEYS.includes(b.key as ToggleKey) || typeof b.value !== 'boolean') {
      return reply.code(400).send({ error: 'bad_request' });
    }
    deps.repos.chats.setToggle(jid, b.key as ToggleKey, b.value);
    deps.repos.adminLog.add(jid, '', 'settings', `${b.key} → ${b.value ? 'on' : 'off'} (панель)`);
    return { ok: true, settings: deps.repos.chats.get(jid) };
  });

  app.post('/api/groups/:jid/welcome-text', async (req, reply) => {
    const { jid } = req.params as { jid: string };
    const { text } = body<{ text: string }>(req);
    if (typeof text !== 'string' || text.trim() === '' || text.length > 500) {
      return reply.code(400).send({ error: 'bad_text' });
    }
    deps.repos.chats.setWelcomeText(jid, text.trim());
    return { ok: true };
  });

  /* ---------- Стоп-слова ---------- */

  app.get('/api/groups/:jid/words', async (req) => {
    const { jid } = req.params as { jid: string };
    return deps.repos.badwords.list(jid);
  });

  app.post('/api/groups/:jid/words/add', async (req, reply) => {
    const { jid } = req.params as { jid: string };
    const b = body<{ pattern: string; isRegex?: boolean }>(req);
    const pattern = typeof b.pattern === 'string' ? b.pattern.trim() : '';
    if (pattern === '' || pattern.length > 100) return reply.code(400).send({ error: 'bad_pattern' });
    if (b.isRegex === true && buildWordMatcher([{ pattern, isRegex: true }]).errors.length > 0) {
      return reply.code(400).send({ error: 'bad_regex' });
    }
    const added = deps.repos.badwords.add(jid, pattern, b.isRegex === true);
    return { ok: true, added };
  });

  app.post('/api/groups/:jid/words/remove', async (req) => {
    const { jid } = req.params as { jid: string };
    const { pattern } = body<{ pattern: string }>(req);
    const removed = typeof pattern === 'string' ? deps.repos.badwords.remove(jid, pattern) : false;
    return { ok: true, removed };
  });

  /* ---------- Белый список доменов ---------- */

  app.get('/api/groups/:jid/whitelist', async (req) => {
    const { jid } = req.params as { jid: string };
    return { chat: deps.repos.whitelist.list(jid), global: deps.config.linkWhitelist };
  });

  app.post('/api/groups/:jid/whitelist/add', async (req, reply) => {
    const { jid } = req.params as { jid: string };
    const { domain } = body<{ domain: string }>(req);
    const parsed = typeof domain === 'string' ? parseWhitelistDomain(domain) : null;
    if (parsed === null) return reply.code(400).send({ error: 'bad_domain' });
    const added = deps.repos.whitelist.add(jid, parsed);
    return { ok: true, added };
  });

  app.post('/api/groups/:jid/whitelist/remove', async (req) => {
    const { jid } = req.params as { jid: string };
    const { domain } = body<{ domain: string }>(req);
    const removed = typeof domain === 'string' ? deps.repos.whitelist.remove(jid, domain) : false;
    return { ok: true, removed };
  });

  /* ---------- Нарушители ---------- */

  app.get('/api/groups/:jid/warns', async (req) => {
    const { jid } = req.params as { jid: string };
    return { maxWarns: deps.config.maxWarns, users: deps.repos.warns.listByChat(jid) };
  });

  app.post('/api/groups/:jid/unwarn', async (req, reply) => {
    const { jid } = req.params as { jid: string };
    const { userJid } = body<{ userJid: string }>(req);
    if (typeof userJid !== 'string' || userJid === '') return reply.code(400).send({ error: 'bad_user' });
    const left = deps.repos.warns.remove(jid, userJid);
    return { ok: true, left };
  });

  app.post('/api/groups/:jid/kick', async (req, reply) => {
    const { jid } = req.params as { jid: string };
    const { userJid } = body<{ userJid: string }>(req);
    if (typeof userJid !== 'string' || userJid === '') return reply.code(400).send({ error: 'bad_user' });
    if (!deps.gateway) return reply.code(503).send({ error: 'bot_offline' });
    try {
      await deps.gateway.removeParticipant(jid, userJid);
      deps.repos.warns.reset(jid, userJid);
      deps.repos.adminLog.add(jid, userJid, 'ban', 'из веб-панели');
      return { ok: true };
    } catch (err) {
      deps.logger.warn({ err, chat: jid, user: userJid }, 'kick from dashboard failed');
      // Наружу — только фиксированный код; детали (JID, коды протокола) остаются в логах.
      return reply.code(502).send({ error: 'kick_failed' });
    }
  });

  /* ---------- Журнал модерации ---------- */

  app.get('/api/logs/latest', async (req) => {
    const q = req.query as { limit?: string };
    const limit = Math.min(Math.max(Math.trunc(Number(q.limit)) || 100, 1), 500);
    return deps.repos.adminLog.latest(limit);
  });

  app.get('/api/logs/stream', (req, reply) => {
    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    reply.raw.write('retry: 3000\n\n');
    sseClients.add(reply.raw);
    const cleanup = (): void => {
      sseClients.delete(reply.raw);
      off();
      clearInterval(keepAlive);
    };
    const off = deps.bus.on((e) => {
      try {
        reply.raw.write(`data: ${JSON.stringify(e)}\n\n`);
      } catch {
        cleanup();
      }
    });
    const keepAlive = setInterval(() => {
      try {
        reply.raw.write(': ping\n\n');
      } catch {
        cleanup();
      }
    }, 25_000);
    keepAlive.unref?.();
    req.raw.on('close', cleanup);
  });

  /* ---------- Объявления ---------- */

  app.get('/api/announcements', async () =>
    deps.repos.announcements.list().map((a) => ({
      ...a,
      nextRun: a.schedule ? nextRunAfter(a.schedule, new Date())?.toISOString() ?? null : null,
    })),
  );

  app.post('/api/announcements', async (req, reply) => {
    if (!deps.engine) return reply.code(503).send({ error: 'bot_offline' });
    const b = body<{
      title?: string;
      content?: string;
      targets?: 'all' | string[];
      mentionAll?: boolean;
      pin?: boolean;
      scheduleInput?: string | null;
    }>(req);
    const content = typeof b.content === 'string' ? b.content.trim() : '';
    if (content === '' || content.length > 2000) return reply.code(400).send({ error: 'bad_content' });
    const { targets } = b;
    if (
      targets !== 'all' &&
      (!Array.isArray(targets) ||
        targets.length === 0 ||
        !targets.every((t) => typeof t === 'string' && GROUP_JID_RE.test(t)))
    ) {
      return reply.code(400).send({ error: 'bad_targets' });
    }
    const title = typeof b.title === 'string' ? b.title.trim() : '';
    if (title.length > 200) return reply.code(400).send({ error: 'bad_title' });
    let schedule = null;
    if (typeof b.scheduleInput === 'string' && b.scheduleInput.trim() !== '') {
      schedule = parseSchedule(b.scheduleInput);
      if (!schedule) return reply.code(400).send({ error: 'bad_schedule' });
    }
    const { id, result } = await deps.engine.createAndMaybeSend({
      title,
      content,
      targetJids: targets,
      mentionAll: b.mentionAll === true,
      pinMessage: b.pin === true,
      schedule,
    });
    return { ok: true, id, sent: result?.sent ?? null, failed: result?.failed ?? [] };
  });

  app.post('/api/announcements/:id/send', async (req, reply) => {
    if (!deps.engine) return reply.code(503).send({ error: 'bot_offline' });
    const id = Number((req.params as { id: string }).id);
    const row = deps.repos.announcements.get(id);
    if (!row) return reply.code(404).send({ error: 'not_found' });
    const result = await deps.engine.send(row);
    return { ok: true, sent: result.sent, failed: result.failed };
  });

  app.post('/api/announcements/:id/pause', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const row = deps.repos.announcements.get(id);
    if (!row) return reply.code(404).send({ error: 'not_found' });
    deps.repos.announcements.setStatus(id, 'paused');
    return { ok: true };
  });

  app.post('/api/announcements/:id/resume', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const row = deps.repos.announcements.get(id);
    if (!row) return reply.code(404).send({ error: 'not_found' });
    // Уже отправленное разовое возвращаем в 'sent': 'pending' разослал бы его повторно.
    const status = row.schedule ? 'active' : row.lastSentAt !== null ? 'sent' : 'pending';
    deps.repos.announcements.setStatus(id, status);
    return { ok: true };
  });

  app.post('/api/announcements/:id/delete', async (req) => {
    const id = Number((req.params as { id: string }).id);
    return { ok: true, deleted: deps.repos.announcements.delete(id) };
  });

  /* ---------- FAQ ---------- */

  app.get('/api/groups/:jid/faq', async (req) => {
    const { jid } = req.params as { jid: string };
    return deps.repos.faq.list(jid);
  });

  app.post('/api/groups/:jid/faq/add', async (req, reply) => {
    const { jid } = req.params as { jid: string };
    const b = body<{ question: string; answer: string }>(req);
    const q = typeof b.question === 'string' ? b.question.trim() : '';
    const a = typeof b.answer === 'string' ? b.answer.trim() : '';
    if (q === '' || a === '' || q.length > 300 || a.length > 1000) {
      return reply.code(400).send({ error: 'bad_faq' });
    }
    const id = deps.repos.faq.add(jid, q, a);
    return { ok: true, id };
  });

  app.post('/api/groups/:jid/faq/remove', async (req) => {
    const { jid } = req.params as { jid: string };
    const { id } = body<{ id: number }>(req);
    const removed = typeof id === 'number' ? deps.repos.faq.remove(jid, id) : false;
    return { ok: true, removed };
  });

  /* ---------- Рекомендации помощника ---------- */

  app.get('/api/advice', async () => adviseAll(deps.repos));

  /* ---------- Страница ---------- */

  app.get('/', async (_req, reply) =>
    reply.code(200).header('Content-Type', 'text/html; charset=utf-8').send(DASHBOARD_HTML),
  );

  return app;
}

/** Запуск HTTP-сервера панели. */
export async function startDashboard(
  deps: DashboardDeps,
): Promise<{ app: FastifyInstance; url: string }> {
  const app = buildDashboard(deps);
  await app.listen({ host: deps.config.dashboardHost, port: deps.config.dashboardPort });
  const url = `http://${deps.config.dashboardHost}:${deps.config.dashboardPort}`;
  deps.logger.info({ url }, 'веб-панель запущена');
  return { app, url };
}
