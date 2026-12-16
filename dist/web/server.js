import Fastify from 'fastify';
import QRCode from 'qrcode';
import { SessionManager } from './auth.js';
import { DASHBOARD_HTML } from './page.js';
import { parseSchedule, nextRunAfter } from '../announcements/schedule.js';
import { adviseAll } from '../assistant/advisor.js';
const TOGGLE_KEYS = ['antilink', 'antispam', 'welcome'];
function body(req) {
    return (req.body ?? {});
}
function unauthorized(reply) {
    void reply.code(401).send({ error: 'unauthorized' });
}
/** Собирает Fastify-приложение панели. Чистая фабрика — в тестах через app.inject. */
export function buildDashboard(deps) {
    // forceCloseConnections: иначе app.close() при остановке бота будет ждать
    // вечно, пока открыт SSE-стрим живого лога в чьём-то браузере.
    const app = Fastify({ logger: false, forceCloseConnections: true });
    const password = deps.config.dashboardPassword;
    if (password === '' || password === 'admin') {
        // Fail-closed: панель с дефолтным/пустым паролем не стартует вообще.
        throw new Error('DASHBOARD_PASSWORD не задан или равен дефолтному "admin". Задайте надёжный пароль в .env — панель без него не стартует.');
    }
    const sessions = new SessionManager(password);
    // Открытые SSE-стримы: закрываем их при остановке приложения, иначе
    // app.close() будет ждать завершения «бесконечных» соединений живого лога.
    const sseClients = new Set();
    app.addHook('onClose', async () => {
        for (const res of sseClients) {
            try {
                res.end();
            }
            catch {
                /* уже закрыт */
            }
        }
        sseClients.clear();
    });
    // Всё под /api закрыто, кроме логина; сама страница открыта (JS покажет форму входа).
    // ВАЖНО: проверяем ДЕКОДИРОВАННЫЙ путь — find-my-way декодирует URI до матчинга,
    // поэтому сырой req.url вида /%61pi/groups обошёл бы проверку префикса (auth bypass).
    app.addHook('onRequest', async (req, reply) => {
        const rawPath = req.url.split('?')[0] ?? '';
        let path = rawPath;
        try {
            path = decodeURIComponent(rawPath);
        }
        catch {
            return unauthorized(reply); // битое кодирование — не пускаем
        }
        if (!path.startsWith('/api/') || path === '/api/login')
            return;
        if (!sessions.verifyCookieHeader(req.headers.cookie))
            unauthorized(reply);
    });
    /* ---------- Аутентификация ---------- */
    app.post('/api/login', async (req, reply) => {
        const ip = req.ip;
        if (!sessions.allowLoginAttempt(ip)) {
            return reply.code(429).send({ error: 'too_many_attempts' });
        }
        const { password } = body(req);
        if (typeof password !== 'string' || !sessions.verifyPassword(password)) {
            sessions.noteLoginFailure(ip);
            return reply.code(401).send({ error: 'wrong_password' });
        }
        sessions.noteLoginSuccess(ip);
        return reply
            .code(200)
            .header('Set-Cookie', sessions.cookieHeader())
            .send({ ok: true });
    });
    app.post('/api/logout', async (_req, reply) => reply.code(200).header('Set-Cookie', sessions.clearCookieHeader()).send({ ok: true }));
    app.get('/api/me', async () => ({ ok: true }));
    /* ---------- Статус бота ---------- */
    app.get('/api/status', async () => {
        const snap = deps.status.snapshot();
        let qrDataUrl = null;
        if (snap.qr) {
            qrDataUrl = await QRCode.toDataURL(snap.qr, { margin: 1, width: 280 });
        }
        return { ...snap, qrDataUrl, canReconnect: deps.onReconnect != null };
    });
    app.post('/api/reconnect', async (_req, reply) => {
        if (!deps.onReconnect)
            return reply.code(503).send({ error: 'bot_offline' });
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
        const { jid } = req.params;
        const b = body(req);
        if (!TOGGLE_KEYS.includes(b.key) || typeof b.value !== 'boolean') {
            return reply.code(400).send({ error: 'bad_request' });
        }
        deps.repos.chats.setToggle(jid, b.key, b.value);
        deps.repos.adminLog.add(jid, '', 'settings', `${b.key} → ${b.value ? 'on' : 'off'} (панель)`);
        return { ok: true, settings: deps.repos.chats.get(jid) };
    });
    app.post('/api/groups/:jid/welcome-text', async (req, reply) => {
        const { jid } = req.params;
        const { text } = body(req);
        if (typeof text !== 'string' || text.trim() === '' || text.length > 500) {
            return reply.code(400).send({ error: 'bad_text' });
        }
        deps.repos.chats.setWelcomeText(jid, text.trim());
        return { ok: true };
    });
    /* ---------- Стоп-слова ---------- */
    app.get('/api/groups/:jid/words', async (req) => {
        const { jid } = req.params;
        return deps.repos.badwords.list(jid);
    });
    app.post('/api/groups/:jid/words/add', async (req, reply) => {
        const { jid } = req.params;
        const b = body(req);
        const pattern = typeof b.pattern === 'string' ? b.pattern.trim() : '';
        if (pattern === '' || pattern.length > 100)
            return reply.code(400).send({ error: 'bad_pattern' });
        const added = deps.repos.badwords.add(jid, pattern, b.isRegex === true);
        return { ok: true, added };
    });
    app.post('/api/groups/:jid/words/remove', async (req) => {
        const { jid } = req.params;
        const { pattern } = body(req);
        const removed = typeof pattern === 'string' ? deps.repos.badwords.remove(jid, pattern) : false;
        return { ok: true, removed };
    });
    /* ---------- Белый список доменов ---------- */
    app.get('/api/groups/:jid/whitelist', async (req) => {
        const { jid } = req.params;
        return { chat: deps.repos.whitelist.list(jid), global: deps.config.linkWhitelist };
    });
    app.post('/api/groups/:jid/whitelist/add', async (req, reply) => {
        const { jid } = req.params;
        const { domain } = body(req);
        if (typeof domain !== 'string' || domain.trim() === '') {
            return reply.code(400).send({ error: 'bad_domain' });
        }
        const added = deps.repos.whitelist.add(jid, domain);
        return { ok: true, added };
    });
    app.post('/api/groups/:jid/whitelist/remove', async (req) => {
        const { jid } = req.params;
        const { domain } = body(req);
        const removed = typeof domain === 'string' ? deps.repos.whitelist.remove(jid, domain) : false;
        return { ok: true, removed };
    });
    /* ---------- Нарушители ---------- */
    app.get('/api/groups/:jid/warns', async (req) => {
        const { jid } = req.params;
        return { maxWarns: deps.config.maxWarns, users: deps.repos.warns.listByChat(jid) };
    });
    app.post('/api/groups/:jid/unwarn', async (req, reply) => {
        const { jid } = req.params;
        const { userJid } = body(req);
        if (typeof userJid !== 'string' || userJid === '')
            return reply.code(400).send({ error: 'bad_user' });
        const left = deps.repos.warns.remove(jid, userJid);
        return { ok: true, left };
    });
    app.post('/api/groups/:jid/kick', async (req, reply) => {
        const { jid } = req.params;
        const { userJid } = body(req);
        if (typeof userJid !== 'string' || userJid === '')
            return reply.code(400).send({ error: 'bad_user' });
        if (!deps.gateway)
            return reply.code(503).send({ error: 'bot_offline' });
        try {
            await deps.gateway.removeParticipant(jid, userJid);
            deps.repos.warns.reset(jid, userJid);
            deps.repos.adminLog.add(jid, userJid, 'ban', 'из веб-панели');
            return { ok: true };
        }
        catch (err) {
            deps.logger.warn({ err, chat: jid, user: userJid }, 'kick from dashboard failed');
            // Наружу — только фиксированный код; детали (JID, коды протокола) остаются в логах.
            return reply.code(502).send({ error: 'kick_failed' });
        }
    });
    /* ---------- Журнал модерации ---------- */
    app.get('/api/logs/latest', async (req) => {
        const q = req.query;
        const limit = Math.min(Math.max(Number(q.limit) || 100, 1), 500);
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
        const cleanup = () => {
            sseClients.delete(reply.raw);
            off();
            clearInterval(keepAlive);
        };
        const off = deps.bus.on((e) => {
            try {
                reply.raw.write(`data: ${JSON.stringify(e)}\n\n`);
            }
            catch {
                cleanup();
            }
        });
        const keepAlive = setInterval(() => {
            try {
                reply.raw.write(': ping\n\n');
            }
            catch {
                cleanup();
            }
        }, 25_000);
        keepAlive.unref?.();
        req.raw.on('close', cleanup);
    });
    /* ---------- Объявления ---------- */
    app.get('/api/announcements', async () => deps.repos.announcements.list().map((a) => ({
        ...a,
        nextRun: a.schedule ? nextRunAfter(a.schedule, new Date())?.toISOString() ?? null : null,
    })));
    app.post('/api/announcements', async (req, reply) => {
        if (!deps.engine)
            return reply.code(503).send({ error: 'bot_offline' });
        const b = body(req);
        const content = typeof b.content === 'string' ? b.content.trim() : '';
        if (content === '' || content.length > 2000)
            return reply.code(400).send({ error: 'bad_content' });
        if (b.targets !== 'all' && (!Array.isArray(b.targets) || b.targets.length === 0)) {
            return reply.code(400).send({ error: 'bad_targets' });
        }
        let schedule = null;
        if (typeof b.scheduleInput === 'string' && b.scheduleInput.trim() !== '') {
            schedule = parseSchedule(b.scheduleInput);
            if (!schedule)
                return reply.code(400).send({ error: 'bad_schedule' });
        }
        const { id, result } = await deps.engine.createAndMaybeSend({
            title: typeof b.title === 'string' ? b.title.trim() : '',
            content,
            targetJids: b.targets === 'all' ? 'all' : b.targets,
            mentionAll: b.mentionAll === true,
            pinMessage: b.pin === true,
            schedule,
        });
        return { ok: true, id, sent: result?.sent ?? null, failed: result?.failed ?? [] };
    });
    app.post('/api/announcements/:id/send', async (req, reply) => {
        if (!deps.engine)
            return reply.code(503).send({ error: 'bot_offline' });
        const id = Number(req.params.id);
        const row = deps.repos.announcements.get(id);
        if (!row)
            return reply.code(404).send({ error: 'not_found' });
        const result = await deps.engine.send(row);
        return { ok: true, sent: result.sent, failed: result.failed };
    });
    app.post('/api/announcements/:id/pause', async (req, reply) => {
        const id = Number(req.params.id);
        const row = deps.repos.announcements.get(id);
        if (!row)
            return reply.code(404).send({ error: 'not_found' });
        deps.repos.announcements.setStatus(id, 'paused');
        return { ok: true };
    });
    app.post('/api/announcements/:id/resume', async (req, reply) => {
        const id = Number(req.params.id);
        const row = deps.repos.announcements.get(id);
        if (!row)
            return reply.code(404).send({ error: 'not_found' });
        deps.repos.announcements.setStatus(id, row.schedule ? 'active' : 'pending');
        return { ok: true };
    });
    app.post('/api/announcements/:id/delete', async (req) => {
        const id = Number(req.params.id);
        return { ok: true, deleted: deps.repos.announcements.delete(id) };
    });
    /* ---------- FAQ ---------- */
    app.get('/api/groups/:jid/faq', async (req) => {
        const { jid } = req.params;
        return deps.repos.faq.list(jid);
    });
    app.post('/api/groups/:jid/faq/add', async (req, reply) => {
        const { jid } = req.params;
        const b = body(req);
        const q = typeof b.question === 'string' ? b.question.trim() : '';
        const a = typeof b.answer === 'string' ? b.answer.trim() : '';
        if (q === '' || a === '' || q.length > 300 || a.length > 1000) {
            return reply.code(400).send({ error: 'bad_faq' });
        }
        const id = deps.repos.faq.add(jid, q, a);
        return { ok: true, id };
    });
    app.post('/api/groups/:jid/faq/remove', async (req) => {
        const { jid } = req.params;
        const { id } = body(req);
        const removed = typeof id === 'number' ? deps.repos.faq.remove(jid, id) : false;
        return { ok: true, removed };
    });
    /* ---------- Рекомендации помощника ---------- */
    app.get('/api/advice', async () => adviseAll(deps.repos));
    /* ---------- Страница ---------- */
    app.get('/', async (_req, reply) => reply.code(200).header('Content-Type', 'text/html; charset=utf-8').send(DASHBOARD_HTML));
    return app;
}
/** Запуск HTTP-сервера панели. */
export async function startDashboard(deps) {
    const app = buildDashboard(deps);
    await app.listen({ host: deps.config.dashboardHost, port: deps.config.dashboardPort });
    const url = `http://${deps.config.dashboardHost}:${deps.config.dashboardPort}`;
    deps.logger.info({ url }, 'веб-панель запущена');
    return { app, url };
}
//# sourceMappingURL=server.js.map