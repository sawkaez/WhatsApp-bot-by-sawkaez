import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestWaWebVersion,
  makeCacheableSignalKeyStore,
  proto,
  useMultiFileAuthState,
  type GroupMetadata,
  type WAMessageKey,
  type WAVersion,
} from '@whiskeysockets/baileys';
import qrcode from 'qrcode-terminal';
import { config } from '../config.js';
import { logger } from '../logger.js';
import { GroupMetadataCache } from './metadataCache.js';
import type { BotStatus } from './status.js';

export type BaileysSocket = ReturnType<typeof makeWASocket>;

export interface CloseInfo {
  /** Boom statusCode, если ошибка его несла (см. DisconnectReason). */
  statusCode?: number;
  /** 401 — сессия отвязана: без новой привязки не взлетит. */
  loggedOut: boolean;
  /** true, если аккаунт успел привязаться (creds.me выставлен). */
  hadCredentials: boolean;
}

export interface SocketHandlers {
  onOpen?: () => void | Promise<void>;
  onClose?: (info: CloseInfo) => void | Promise<void>;
}

/** Подавление повторных одинаковых QR: первый живёт 60с, ротации каждые 20с. */
let lastPrintedQr: string | null = null;

function statusCodeOf(err: unknown): number | undefined {
  const out = (err as { output?: { statusCode?: unknown } } | null | undefined)?.output?.statusCode;
  return typeof out === 'number' ? out : undefined;
}

/**
 * Создаёт сокет Baileys и ЗАПУСКАЕТ подключение в фоне (без ожидания):
 * при недоступной сети WhatsApp блокирующий connect() отваливался бы по
 * таймауту и не давал стартовать веб-панели. Ошибки подключения приходят
 * через connection.update → onClose; повторные попытки решает встроенная
 * defaultReconnectPolicy (backoff 1s→30s, стоп на loggedOut/forbidden/replaced).
 *
 * Используется режим autoConnect:false (новинка v7): сокет переживает разрывы,
 * connect() можно звать повторно (кнопка «Переподключить» в панели).
 *
 * printQRInTerminal в v7 удалён — QR печатаем сами через qrcode-terminal.
 */
export async function createBaileysSocket(
  handlers: SocketHandlers = {},
  metadataCache: GroupMetadataCache = new GroupMetadataCache(),
  messageCache?: { getByKey(key: unknown): unknown | undefined },
  status?: BotStatus,
): Promise<{ sock: BaileysSocket; saveCreds: () => Promise<void> }> {
  const { state, saveCreds } = await useMultiFileAuthState(config.authDir);

  // Свежая версия протокола WA Web; без сети — встроенная в библиотеку.
  let version: WAVersion | undefined;
  try {
    // Таймаут обязателен: при недоступной сети fetch без signal может висеть бесконечно.
    const res = await fetchLatestWaWebVersion({ signal: AbortSignal.timeout(10_000) });
    if (res.error) {
      logger.warn({ err: res.error }, 'не удалось узнать свежую версию WA Web — используем встроенную');
    } else {
      version = res.version;
      logger.debug({ version: version.join('.') }, 'версия WA Web получена');
    }
  } catch (err) {
    logger.warn({ err }, 'fetchLatestWaWebVersion failed — используем встроенную версию');
  }

  const baileysLogger = logger.child({ module: 'baileys' });

  const sock = makeWASocket({
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, baileysLogger),
    },
    version,
    browser: Browsers.ubuntu('Chrome'),
    logger: baileysLogger,
    markOnlineOnConnect: false,
    emitOwnEvents: false,
    autoConnect: false,
    // Кэш метаданных: иначе Baileys дёргает сервер на каждое групповое сообщение.
    cachedGroupMetadata: async (jid: string) =>
      metadataCache.getFresh(jid) as GroupMetadata | undefined,
    // v7.2+: getMessage нужен и для retry-переотправок, и как fallback message-secret.
    // Отвечаем из кэша недавних сообщений по любым ключам (включая fromMe:false).
    getMessage: async (key: WAMessageKey) => {
      const msg = messageCache?.getByKey(key);
      return (msg ?? undefined) as proto.IMessage | undefined;
    },
    // ВАЖНО: не отключаем sync полностью (в v7 это DANGER — теряются начальные
    // LID-маппинги и ломается адресация). Пропускаем только лёгкие типы
    // (INITIAL_BOOTSTRAP, NON_BLOCKING_DATA), а тяжёлые FULL/RECENT/ON_DEMAND отсекаем.
    shouldSyncHistoryMessage: ({ syncType }) => {
      const t = syncType ?? -1;
      return (
        t === proto.HistorySync.HistorySyncType.INITIAL_BOOTSTRAP ||
        t === proto.HistorySync.HistorySyncType.NON_BLOCKING_DATA ||
        t === proto.HistorySync.HistorySyncType.INITIAL_STATUS_V3 ||
        t === proto.HistorySync.HistorySyncType.PUSH_NAME
      );
    },
  });

  sock.ev.on('creds.update', () => {
    saveCreds().catch((err) => logger.warn({ err }, 'saveCreds failed'));
  });

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      status?.setQr(qr); // панель получает QR всегда (дедуп нужен только для терминала)
      if (qr !== lastPrintedQr) {
        lastPrintedQr = qr;
        logger.info('Отсканируйте QR-код: WhatsApp → Настройки → Связанные устройства → Привязка устройства');
        qrcode.generate(qr, { small: true });
      }
    }

    if (connection === 'open') {
      const u = sock.user;
      logger.info({ id: u?.id, lid: u?.lid, name: u?.name }, 'подключено к WhatsApp');
      status?.setOnline(u);
      // Обработчики могут быть async: реджекты не должны улетать в unhandledRejection.
      Promise.resolve(handlers.onOpen?.()).catch((err) => logger.error({ err }, 'onOpen handler failed'));
    }

    if (connection === 'close') {
      const statusCode = statusCodeOf(lastDisconnect?.error);
      const loggedOut = statusCode === DisconnectReason.loggedOut;
      const hadCredentials = Boolean(state.creds.me);
      status?.setOffline(
        lastDisconnect?.error instanceof Error ? lastDisconnect.error.message : undefined,
      );
      logger.warn(
        { statusCode, loggedOut, initiatedBy: lastDisconnect?.initiatedBy },
        'соединение закрыто',
      );
      Promise.resolve(handlers.onClose?.({ statusCode, loggedOut, hadCredentials })).catch((err) =>
        logger.error({ err }, 'onClose handler failed'),
      );
    }
  });

  void sock.connect().catch((err) => {
    // Начальная попытка не удалась (например, нет сети до WA). Не фатально:
    // дальнейшее решает reconnect-политика и кнопка переподключения в панели.
    logger.warn({ err }, 'начальная попытка подключения не удалась');
  });
  return { sock, saveCreds };
}
