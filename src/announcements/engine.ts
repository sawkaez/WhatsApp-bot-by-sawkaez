import type { Logger } from 'pino';
import type { Repos } from '../db/index.js';
import type { AnnouncementRow } from '../db/repositories/announcements.js';
import type { GroupGateway } from '../ports.js';
import { isDue, type Schedule } from './schedule.js';

/** Шлюз, который нужен рассылкам: отправка, закрепление, список участников. */
export interface AnnouncementGateway extends GroupGateway {
  /** JID всех участников группы (для mention_all). */
  getParticipants(chatJid: string): Promise<string[]>;
  /** Закрепить сообщение. Может отсутствовать — тогда pin молча пропускается. */
  pinMessage?(chatJid: string, messageId: string): Promise<void>;
}

export interface AnnouncementEngineDeps {
  repos: Repos;
  gateway: AnnouncementGateway;
  logger: Logger;
  /** Тик планировщика (мс). */
  intervalMs?: number;
  now?: () => Date;
  knownGroups?: () => string[];
}

export interface SendResult {
  sent: number;
  failed: { chatJid: string; error: string }[];
}

/**
 * Движок объявлений: мгновенная отправка и планировщик регулярных.
 * Чистый от UI: возвращает результат, а не печатает его.
 */
export class AnnouncementEngine {
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly deps: AnnouncementEngineDeps) {}

  /** Целевые группы объявления: 'all' → все известные. */
  resolveTargets(row: AnnouncementRow): string[] {
    if (row.targetJids === 'all') {
      const known = this.deps.knownGroups?.() ?? this.deps.repos.chats.listKnown().map((c) => c.jid);
      return known;
    }
    return row.targetJids;
  }

  /** Текст + упоминания для одной группы. */
  async buildPayload(row: AnnouncementRow, chatJid: string): Promise<{ text: string; mentions?: string[] }> {
    const text = row.title ? `📣 *${row.title}*\n\n${row.content}` : `📣 ${row.content}`;
    if (!row.mentionAll) return { text };
    try {
      const participants = await this.deps.gateway.getParticipants(chatJid);
      // Упоминания подставляются скрыто (без @в тексте), чтобы не засорять сообщение.
      return { text, mentions: participants };
    } catch (err) {
      this.deps.logger.warn({ err, chat: chatJid }, 'mention_all: не удалось получить участников — шлём без упоминаний');
      return { text };
    }
  }

  /** Отправить объявление по всем целевым группам. Не бросает: ошибки собираются в результат. */
  async send(row: AnnouncementRow): Promise<SendResult> {
    const targets = this.resolveTargets(row);
    const result: SendResult = { sent: 0, failed: [] };

    for (const chatJid of targets) {
      try {
        const { text, mentions } = await this.buildPayload(row, chatJid);
        const messageId = await this.deps.gateway.sendText(chatJid, text, mentions);

        if (row.pinMessage && messageId && this.deps.gateway.pinMessage) {
          try {
            await this.deps.gateway.pinMessage(chatJid, messageId);
          } catch (err) {
            // Нет прав админа или API недоступно — объявление уже отправлено, pin пропускаем.
            this.deps.logger.warn({ err, chat: chatJid }, 'pin failed (bot not admin?)');
          }
        }
        result.sent++;
        this.deps.repos.adminLog.add(chatJid, '', 'announce', row.title || row.content.slice(0, 60));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.deps.logger.error({ err, chat: chatJid, announcement: row.id }, 'announcement send failed');
        result.failed.push({ chatJid, error: msg });
      }
    }

    this.deps.repos.announcements.markSent(row.id, Math.floor(Date.now() / 1000));
    return result;
  }

  /** Создать и (для разового) сразу отправить. Возвращает id и результат отправки. */
  async createAndMaybeSend(input: Parameters<Repos['announcements']['create']>[0]): Promise<{ id: number; result: SendResult | null }> {
    const id = this.deps.repos.announcements.create(input);
    if (input.schedule) return { id, result: null }; // регулярное — отправит планировщик
    const row = this.deps.repos.announcements.get(id);
    if (!row) return { id, result: null };
    const result = await this.send(row);
    return { id, result };
  }

  /* ---------- Планировщик регулярных ---------- */

  start(): void {
    if (this.timer) return;
    const intervalMs = this.deps.intervalMs ?? 60_000;
    this.timer = setInterval(() => {
      void this.tick().catch((err) => this.deps.logger.error({ err }, 'announcement tick failed'));
    }, intervalMs);
    this.timer.unref?.();
    // Разовые объявления, созданные пока бот был офлайн (например, из
    // standalone-панели), отправляем при старте.
    void this.flushPending().catch((err) => this.deps.logger.error({ err }, 'flushPending failed'));
    void this.tick().catch(() => undefined);
  }

  /** Отправить все разовые объявления со статусом 'pending' (никогда не отправлявшиеся). */
  async flushPending(): Promise<void> {
    for (const row of this.deps.repos.announcements.list()) {
      if (row.status === 'pending' && row.schedule === null) {
        this.deps.logger.info({ id: row.id }, 'sending pending announcement');
        await this.send(row);
      }
    }
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Проверить и отправить все «созревшие» регулярные объявления. */
  async tick(): Promise<void> {
    const now = this.deps.now ? this.deps.now() : new Date();
    for (const row of this.deps.repos.announcements.listScheduled()) {
      if (!row.schedule) continue;
      if (isDue(row.schedule, now, row.lastSentAt)) {
        this.deps.logger.info({ id: row.id, schedule: row.schedule }, 'scheduled announcement due');
        await this.send(row);
      }
    }
  }
}

export type { Schedule };
