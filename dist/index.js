import { ModerationBot } from './bot.js';
import { config } from './config.js';
import { createDb, createRepos } from './db/index.js';
import { EventBus } from './db/events.js';
import { restrictFileAccess } from './fsPerms.js';
import { logger } from './logger.js';
import { GroupMetadataCache } from './wa/metadataCache.js';
import { MessageCache } from './wa/messageCache.js';
import { BotStatus } from './wa/status.js';
import { createBaileysSocket } from './wa/socket.js';
import { startDashboard } from './web/server.js';
async function main() {
    logger.info({ dbPath: config.dbPath, authDir: config.authDir, prefix: config.prefix }, 'запуск wa-moderator-bot');
    restrictFileAccess(config.authDir, config.dbPath);
    const db = createDb(config.dbPath);
    const bus = new EventBus();
    const repos = createRepos(db, bus);
    const metadataCache = new GroupMetadataCache();
    const messageCache = new MessageCache();
    const status = new BotStatus();
    let bot = null;
    let sock = null;
    let dashboard = null;
    let shuttingDown = false;
    async function shutdown(code) {
        if (shuttingDown)
            return;
        shuttingDown = true;
        logger.info('останавливаемся…');
        try {
            bot?.stop();
            await dashboard?.app.close();
            // Локальный disconnect: reconnect-политика v7 увидит initiatedBy=local и не будет переподключаться.
            await sock?.disconnect();
        }
        catch (err) {
            logger.warn({ err }, 'ошибка при остановке');
        }
        finally {
            db.close();
            process.exit(code);
        }
    }
    const created = await createBaileysSocket({
        onClose: ({ statusCode, loggedOut, hadCredentials }) => {
            if (loggedOut) {
                logger.fatal(`Сессия отвязана (loggedOut). Удалите каталог сессии (${config.authDir}) и перезапустите бота для новой привязки.`);
                void shutdown(1);
                return;
            }
            // Фатальные коды, на которых встроенная reconnect-политика v7 ОСТАНАВЛИВАЕТСЯ
            // (возвращает false): forbidden (403), connectionReplaced (440), multideviceMismatch (411).
            // Без явной обработки процесс остался бы «зомби»: без переподключения и без выхода.
            const FATAL = new Set([401, 403, 440, 411]);
            if (statusCode !== undefined && FATAL.has(statusCode)) {
                logger.fatal({ statusCode }, 'фатальное отключение без переподключения — завершаем процесс');
                void shutdown(1);
                return;
            }
            if (!hadCredentials) {
                // Сессия так и не привязана (QR не сканировали / нет сети до WA).
                // НЕ завершаем процесс: панель остаётся доступна, кнопка
                // «Переподключить» выдаст свежий QR, когда сеть появится.
                logger.warn('Сессия не привязана и подключение остановлено. Откройте панель и нажмите «Переподключить» (или перезапустите бота для нового QR).');
                return;
            }
            // Остальные разрывы: defaultReconnectPolicy переподключается сама (backoff 1s→30s).
        },
        onOpen: () => {
            logger.info('✅ Бот в сети. Добавьте его в группу и выдайте права администратора.');
        },
    }, metadataCache, messageCache, status);
    sock = created.sock;
    bot = new ModerationBot({ sock, repos, config, logger, metadataCache, messageCache });
    bot.start();
    // Веб-панель — вместе с ботом (и отдельной командой: npm run panel).
    // При небезопасном пароле buildDashboard бросает — панель не стартует (fail-closed),
    // бот продолжает работу.
    if (config.dashboardEnabled) {
        try {
            dashboard = await startDashboard({
                repos,
                config,
                logger,
                status,
                bus,
                gateway: bot.gateway,
                engine: bot.announcements,
                onReconnect: () => {
                    // autoConnect:false → сокет переживает разрывы и умеет connect() повторно.
                    if (sock)
                        void sock.connect().catch((err) => logger.warn({ err }, 'manual reconnect failed'));
                },
            });
            logger.info(`📊 Панель управления: http://${config.dashboardHost}:${config.dashboardPort}`);
        }
        catch (err) {
            logger.error({ err }, 'веб-панель не запустилась (порт занят?) — бот продолжает работать');
        }
    }
    process.on('SIGINT', () => void shutdown(0));
    process.on('SIGTERM', () => void shutdown(0));
}
main().catch((err) => {
    logger.fatal({ err }, 'фатальная ошибка при запуске');
    process.exit(1);
});
//# sourceMappingURL=index.js.map