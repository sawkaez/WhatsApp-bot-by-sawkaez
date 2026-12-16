import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
/**
 * Сессионная авторизация панели: пароль из .env + подписанная HMAC-кука.
 * Секрет генерируется при старте процесса — сессии не переживают перезапуск
 * (это фича: утёкшая кука недолговечна).
 */
const COOKIE_NAME = 'wamod_session';
const SESSION_TTL_MS = 7 * 24 * 3600 * 1000; // неделя
const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;
export class SessionManager {
    now;
    cookieName = COOKIE_NAME;
    secret = randomBytes(32);
    passwordHash;
    failures = new Map();
    constructor(password, now = () => Date.now()) {
        this.now = now;
        this.passwordHash = createHmac('sha256', 'pw').update(password).digest();
    }
    /** Сравнение пароля в постоянном времени. */
    verifyPassword(password) {
        const hash = createHmac('sha256', 'pw').update(password).digest();
        return timingSafeEqual(hash, this.passwordHash);
    }
    /** Лимит попыток логина по IP: true, если попытка разрешена. */
    allowLoginAttempt(ip) {
        const now = this.now();
        this.sweep(now);
        const rec = this.failures.get(ip);
        if (!rec || now >= rec.resetAt) {
            this.failures.set(ip, { count: 0, resetAt: now + LOGIN_WINDOW_MS });
            return true;
        }
        return rec.count < LOGIN_MAX_ATTEMPTS;
    }
    /** Протухшие записи вычищаем — мапа не должна расти бесконечно при панели в открытой сети. */
    sweep(now) {
        if (this.failures.size < 1000)
            return;
        for (const [ip, rec] of this.failures) {
            if (now >= rec.resetAt)
                this.failures.delete(ip);
        }
        // Если и после свипа переполнено — жёсткий сброс (под атакой лимитер важнее истории).
        if (this.failures.size >= 10_000)
            this.failures.clear();
    }
    noteLoginFailure(ip) {
        const now = this.now();
        const rec = this.failures.get(ip);
        if (!rec || now >= rec.resetAt) {
            this.failures.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
        }
        else {
            rec.count++;
        }
    }
    /** Успешный логин обнуляет счётчик промахов — верный пароль не должен страдать от чужих ошибок с того же IP. */
    noteLoginSuccess(ip) {
        this.failures.delete(ip);
    }
    /** Выдать значение сессионной куки. */
    issue() {
        const ts = String(this.now());
        const sig = this.sign(ts);
        return `${ts}.${sig}`;
    }
    /** Проверить значение куки. */
    verify(value) {
        if (!value)
            return false;
        const dot = value.lastIndexOf('.');
        if (dot <= 0)
            return false;
        const ts = value.slice(0, dot);
        const sig = value.slice(dot + 1);
        if (!/^\d+$/.test(ts))
            return false;
        const expected = this.sign(ts);
        if (sig.length !== expected.length)
            return false;
        if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expected)))
            return false;
        return this.now() - Number(ts) <= SESSION_TTL_MS;
    }
    /** Извлечь и проверить куку из заголовка Cookie. */
    verifyCookieHeader(header) {
        if (!header)
            return false;
        for (const part of header.split(';')) {
            const eq = part.indexOf('=');
            if (eq === -1)
                continue;
            if (part.slice(0, eq).trim() === this.cookieName) {
                return this.verify(part.slice(eq + 1).trim());
            }
        }
        return false;
    }
    /** Строка Set-Cookie для выдачи сессии. */
    cookieHeader() {
        return `${this.cookieName}=${this.issue()}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL_MS / 1000}`;
    }
    clearCookieHeader() {
        return `${this.cookieName}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;
    }
    sign(ts) {
        return createHmac('sha256', this.secret).update(ts).digest('hex');
    }
}
//# sourceMappingURL=auth.js.map