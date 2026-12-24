import { config } from './config.js';
import { createDb, createRepos } from './db/index.js';
import { EventBus } from './db/events.js';
import { restrictFileAccess } from './fsPerms.js';
import { logger } from './logger.js';
import { BotStatus } from './wa/status.js';
import { startDashboard } from './web/server.js';
/**
 * Отдельный запуск веб-панели без бота (standalone): панель работает поверх
 * той же SQLite-базы, кнопки кика и переподключения недоступны (бот офлайн).
 */
async function main() {
    restrictFileAccess(config.authDir, config.dbPath);
    const db = createDb(config.dbPath);
    const bus = new EventBus();
    const repos = createRepos(db, bus);
    const status = new BotStatus();
    status.setOffline('бот запущен отдельно (standalone-панель)');
    const { app, url } = await startDashboard({
        repos,
        config,
        logger,
        status,
        bus,
        gateway: null,
        onReconnect: null,
    });
    console.log(`Панель: ${url} (пароль из DASHBOARD_PASSWORD)`);
    const shutdown = () => {
        void app.close().finally(() => {
            db.close();
            process.exit(0);
        });
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
}
main().catch((err) => {
    logger.fatal({ err }, 'не удалось запустить панель');
    process.exit(1);
});
//# sourceMappingURL=panel.js.map