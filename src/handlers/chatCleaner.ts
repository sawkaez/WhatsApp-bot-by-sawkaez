import type { Logger } from 'pino';
import type { Repos } from '../db/index.js';
import type { GroupGateway } from '../ports.js';

/** Больше за один раз не удаляем: массовые действия WhatsApp может счесть подозрительными. */
export const CLEAR_MAX = 300;
export const CLEAR_DEFAULT = 50;

export interface ClearResult {
  deleted: number;
  failed: number;
}

export interface ChatCleanerDeps {
  repos: Repos;
  gateway: GroupGateway;
  logger: Logger;
  /** Пауза между удалениями (мс). */
  delayMs?: number;
}

/** Удаляет у всех последние сообщения группы, которые бот видел. */
export class ChatCleaner {
  private readonly busy = new Set<string>();

  constructor(private readonly deps: ChatCleanerDeps) {}

  isBusy(chatJid: string): boolean {
    return this.busy.has(chatJid);
  }

  /** null — очистка этой группы уже идёт. */
  async clear(chatJid: string, limit: number, by: string): Promise<ClearResult | null> {
    if (this.busy.has(chatJid)) return null;
    this.busy.add(chatJid);
    const { repos, gateway, logger } = this.deps;
    const result: ClearResult = { deleted: 0, failed: 0 };
    try {
      let failuresInRow = 0;
      for (const m of repos.messageLog.latest(chatJid, Math.min(limit, CLEAR_MAX))) {
        try {
          await gateway.deleteMessage(chatJid, m.messageId, m.senderJid, m.fromMe, m.rawKey);
          repos.messageLog.remove(chatJid, m.messageId);
          result.deleted++;
          failuresInRow = 0;
        } catch (err) {
          logger.warn({ err, chat: chatJid, messageId: m.messageId }, 'clear: delete failed');
          result.failed++;
          if (++failuresInRow >= 5) break; // нет связи или прав — дальше пытаться незачем
        }
        await new Promise((resolve) => setTimeout(resolve, this.deps.delayMs ?? 400));
      }
      repos.adminLog.add(chatJid, by, 'clear', `удалено сообщений: ${result.deleted}`);
      return result;
    } finally {
      this.busy.delete(chatJid);
    }
  }
}
