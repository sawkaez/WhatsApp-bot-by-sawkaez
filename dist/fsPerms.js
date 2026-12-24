import { chmodSync, existsSync } from 'node:fs';
import process from 'node:process';
/**
 * Файлы сессии WhatsApp дают полный доступ к аккаунту, а в базе лежат номера участников:
 * другим пользователям сервера они видны быть не должны. Новые файлы создаём закрытыми,
 * права уже существующих исправляем. На Windows права POSIX не действуют.
 */
export function restrictFileAccess(authDir, dbPath) {
    process.umask(0o077);
    if (existsSync(authDir))
        chmodSync(authDir, 0o700);
    for (const file of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) {
        if (existsSync(file))
            chmodSync(file, 0o600);
    }
}
//# sourceMappingURL=fsPerms.js.map