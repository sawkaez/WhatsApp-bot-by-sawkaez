// Запуск сайта «Цветы по соседству».
import path from 'node:path';
import { createApp } from './src/app.js';

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '0.0.0.0';

// TRUST_PROXY=1 — если сайт стоит за nginx или другим прокси (нужно для верного IP посетителя и https).
const tp = process.env.TRUST_PROXY;
const trustProxy = !tp ? false : /^\d+$/.test(tp) ? Number(tp) : tp;

const { app, close } = createApp({
  storageDir: process.env.STORAGE_DIR ? path.resolve(process.env.STORAGE_DIR) : undefined,
  adminPassword: process.env.ADMIN_PASSWORD || '',
  trustProxy,
});

const server = app.listen(port, host, () => {
  console.log(`Цветы по соседству: http://localhost:${port}`);
  if (!process.env.ADMIN_PASSWORD) console.log('Страница управления /admin выключена: не задан ADMIN_PASSWORD.');
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close(() => { close(); process.exit(0); });
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
