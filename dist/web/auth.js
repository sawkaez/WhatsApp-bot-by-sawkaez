import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
/**
 * Сессионная авторизация панели: пароль из .env + случайный токен в куке.
 * Сессии хранятся в памяти: выход отзывает токен сразу, а перезапуск процесса — все
 * (это фича: утёкшая кука недолговечна).
 */
const COOKIE_NAME = 'wamod_session';
const SESSION_TTL_MS = 7 * 24 * 3600 * 1000; // неделя
const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;
export class SessionManager {
    now;
    cookieName = COOKIE_NAME;
    /** Токен → момент истечения (unix-мс). */
    sessions = new Map();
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
        const now = this.now();
        for (const [token, expiresAt] of this.sessions) {
            if (now >= expiresAt)
                this.sessions.delete(token);
        }
        const token = randomBytes(32).toString('hex');
        this.sessions.set(token, now + SESSION_TTL_MS);
        return token;
    }
    /** Проверить значение куки. */
    verify(value) {
        if (!value)
            return false;
        const expiresAt = this.sessions.get(value);
        return expiresAt !== undefined && this.now() < expiresAt;
    }
    /** Проверить сессию по заголовку Cookie. */
    verifyCookieHeader(header) {
        return this.verify(this.tokenFrom(header));
    }
    /** Отозвать сессию (выход): украденная кука перестаёт работать. */
    revokeCookieHeader(header) {
        const token = this.tokenFrom(header);
        if (token)
            this.sessions.delete(token);
    }
    tokenFrom(header) {
        for (const part of (header ?? '').split(';')) {
            const eq = part.indexOf('=');
            if (eq !== -1 && part.slice(0, eq).trim() === this.cookieName)
                return part.slice(eq + 1).trim();
        }
        return undefined;
    }
    /** Строка Set-Cookie для выдачи сессии. secure — панель открыта по HTTPS. */
    cookieHeader(secure = false) {
        return `${this.cookieName}=${this.issue()}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL_MS / 1000}${secure ? '; Secure' : ''}`;
    }
    clearCookieHeader() {
        return `${this.cookieName}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;
    }
}
//# sourceMappingURL=auth.js.map