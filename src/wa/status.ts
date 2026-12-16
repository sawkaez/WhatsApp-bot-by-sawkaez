/**
 * Разделяемое состояние подключения бота для веб-панели.
 * Пишется из обработчиков сокета (socket.ts), читается панелью (web/server.ts).
 * Чистый in-memory класс — легко тестировать.
 */

export type BotConnectionState = 'connecting' | 'online' | 'offline';

export interface BotStatusSnapshot {
  state: BotConnectionState;
  /** Текущая QR-строка для привязки (если сессия не привязана). */
  qr: string | null;
  /** Идентификаторы бота, когда он онлайн. */
  user: { id?: string; lid?: string; name?: string } | null;
  /** С какого момента текущее состояние (unix-ms). */
  since: number;
  /** Последняя ошибка отключения (если была). */
  lastError: string | null;
}

export class BotStatus {
  private state: BotConnectionState = 'connecting';
  private qr: string | null = null;
  private user: BotStatusSnapshot['user'] = null;
  private since: number = Date.now();
  private lastError: string | null = null;

  constructor(private readonly now: () => number = () => Date.now()) {}

  setConnecting(): void {
    this.state = 'connecting';
    this.since = this.now();
  }

  setQr(qr: string): void {
    this.qr = qr;
    this.state = 'connecting';
    this.since = this.now();
  }

  setOnline(user: { id?: string; lid?: string; name?: string } | undefined): void {
    this.state = 'online';
    this.qr = null; // QR больше не нужен
    this.user = user
      ? {
          id: typeof user.id === 'string' ? user.id : undefined,
          lid: typeof user.lid === 'string' ? user.lid : undefined,
          name: typeof user.name === 'string' ? user.name : undefined,
        }
      : null;
    this.since = this.now();
    this.lastError = null;
  }

  setOffline(error?: string): void {
    this.state = 'offline';
    this.qr = null; // мёртвый QR не должен висеть в панели после неудачной привязки
    this.since = this.now();
    this.lastError = error ?? null;
  }

  snapshot(): BotStatusSnapshot {
    return {
      state: this.state,
      qr: this.qr,
      user: this.user,
      since: this.since,
      lastError: this.lastError,
    };
  }
}
