import process from 'node:process';

try {
  // Node >= 20.12: нативная загрузка .env, пакет dotenv не нужен.
  // Отсутствие файла — не ошибка, просто используем значения по умолчанию.
  process.loadEnvFile();
} catch {
  /* .env не обязателен */
}

export interface AppConfig {
  /** Уровень логирования pino: fatal|error|warn|info|debug|trace */
  logLevel: string;
  /** Человекочитаемые логи через pino-pretty */
  logPretty: boolean;
  /** Путь к SQLite-базе */
  dbPath: string;
  /** Директория с файлами сессии Baileys */
  authDir: string;
  /** Префикс команд */
  prefix: string;
  /** Сколько варнов до автоматического кика */
  maxWarns: number;
  /** Анти-спам: максимум сообщений… */
  spamMaxMessages: number;
  /** …за это окно в секундах */
  spamWindowSeconds: number;
  /** Глобальный белый список доменов (дополняет чатовый !allow) */
  linkWhitelist: string[];
  /** JID'ы владельцев бота: полный доступ к админ-командам в любой группе */
  ownerJids: string[];
  /** Через сколько секунд удалять отказ «нет прав» из чата (0 — не удалять) */
  adminDenialDeleteSec: number;
  /** Веб-панель: включена ли */
  dashboardEnabled: boolean;
  /** Веб-панель: хост */
  dashboardHost: string;
  /** Веб-панель: порт */
  dashboardPort: number;
  /** Веб-панель: пароль (пустой = панель не стартует) */
  dashboardPassword: string;
  /** FAQ-помощник: автоответ на вопросы в чате (без команды) */
  faqAutoAnswer: boolean;
  /** Порог уверенности нечёткого совпадения (0..1) */
  faqThreshold: number;
  /** Кулдаун повторного ответа на тот же вопрос в группе, сек */
  faqCooldownSec: number;
}

function envStr(env: Record<string, string | undefined>, name: string, def: string): string {
  const v = env[name];
  return v === undefined || v.trim() === '' ? def : v.trim();
}

function envInt(env: Record<string, string | undefined>, name: string, def: number, min = 1): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') return def;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < min) {
    throw new Error(`Некорректная конфигурация: ${name} должна быть целым числом >= ${min}, получено "${raw}"`);
  }
  return n;
}

function envBool(env: Record<string, string | undefined>, name: string, def: boolean): boolean {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') return def;
  return ['1', 'true', 'yes', 'on'].includes(raw.trim().toLowerCase());
}

function envList(env: Record<string, string | undefined>, name: string): string[] {
  const raw = env[name];
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/** Чистая функция — удобно тестировать, подставляя свой env. */
export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  return {
    logLevel: envStr(env, 'LOG_LEVEL', 'info'),
    logPretty: envBool(env, 'LOG_PRETTY', true),
    dbPath: envStr(env, 'DB_PATH', 'data/moderator.db'),
    authDir: envStr(env, 'AUTH_DIR', 'auth'),
    prefix: envStr(env, 'BOT_PREFIX', '!'),
    maxWarns: envInt(env, 'MAX_WARNS', 3),
    spamMaxMessages: envInt(env, 'SPAM_MAX_MESSAGES', 5),
    spamWindowSeconds: envInt(env, 'SPAM_WINDOW_SECONDS', 10),
    linkWhitelist: envList(env, 'LINK_WHITELIST'),
    ownerJids: envList(env, 'BOT_OWNER').map((s) =>
      s.includes('@') ? s : `${s.replace(/\D/g, '')}@s.whatsapp.net`,
    ),
    adminDenialDeleteSec: envInt(env, 'ADMIN_DENIAL_DELETE_SECONDS', 5, 0),
    dashboardEnabled: envBool(env, 'DASHBOARD_ENABLED', true),
    dashboardHost: envStr(env, 'DASHBOARD_HOST', '127.0.0.1'),
    dashboardPort: envInt(env, 'DASHBOARD_PORT', 3456),
    dashboardPassword: envStr(env, 'DASHBOARD_PASSWORD', 'admin'),
    faqAutoAnswer: envBool(env, 'FAQ_AUTO_ANSWER', true),
    faqThreshold: envInt(env, 'FAQ_THRESHOLD_PERCENT', 55, 0) / 100,
    faqCooldownSec: envInt(env, 'FAQ_COOLDOWN_SECONDS', 60, 0),
  };
}

export const config = loadConfig();
