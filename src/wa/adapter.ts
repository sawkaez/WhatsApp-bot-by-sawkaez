import type { Logger } from 'pino';
import type { MessageLogRepo } from '../db/repositories/messageLog.js';
import type { GroupGateway } from '../ports.js';

/**
 * Минимальный структурный интерфейс сокета: ровно те методы Baileys,
 * которые нужны модерации. Настоящий WASocket удовлетворяет ему
 * структурно — явный импорт типов библиотеки не нужен.
 */
export interface MinimalGroupSocket {
  sendMessage(jid: string, content: unknown, options?: unknown): Promise<unknown>;
  groupMetadata(jid: string): Promise<unknown>;
  groupParticipantsUpdate(jid: string, participants: string[], action: string): Promise<unknown>;
  groupSettingUpdate(jid: string, setting: string): Promise<unknown>;
}

/** Адаптер GroupGateway → вызовы Baileys. */
export class BaileysGateway implements GroupGateway {
  constructor(
    private readonly sock: MinimalGroupSocket,
    private readonly logger: Logger,
    private readonly messageLog?: MessageLogRepo,
  ) {}

  async sendText(chatJid: string, text: string, mentions?: string[]): Promise<string | null> {
    const content: Record<string, unknown> = { text };
    if (mentions && mentions.length > 0) content.mentions = mentions;
    const result = await this.sock.sendMessage(chatJid, content);
    const id = (result as { key?: { id?: unknown } } | null | undefined)?.key?.id;
    if (typeof id !== 'string') return null;
    this.messageLog?.add({ chatJid, messageId: id, senderJid: '', fromMe: true, sentAt: Date.now() });
    return id;
  }

  /**
   * Удаление сообщения для всех. Для чужих сообщений в группе нужно
   * передать participant (автора) и fromMe=false — и бот должен быть админом.
   * Если есть сырой ключ входящего сообщения, используем его целиком:
   * в v7 он несёт participantAlt/addressingMode, которые могут требоваться сервером.
   */
  async deleteMessage(
    chatJid: string,
    messageId: string,
    senderJid: string,
    fromMe: boolean,
    rawKey?: unknown,
  ): Promise<void> {
    let key: Record<string, unknown>;
    if (
      typeof rawKey === 'object' &&
      rawKey !== null &&
      typeof (rawKey as Record<string, unknown>).remoteJid === 'string' &&
      typeof (rawKey as Record<string, unknown>).id === 'string'
    ) {
      key = { ...(rawKey as Record<string, unknown>) };
    } else {
      key = { remoteJid: chatJid, fromMe, id: messageId };
      if (!fromMe) key.participant = senderJid;
    }
    await this.sock.sendMessage(chatJid, { delete: key });
    this.messageLog?.remove(chatJid, messageId);
  }

  async removeParticipant(chatJid: string, userJid: string): Promise<void> {
    const result = await this.sock.groupParticipantsUpdate(chatJid, [userJid], 'remove');
    // Baileys возвращает массив статусов по участникам; не-2xx считаем ошибкой,
    // иначе тихий отказ (403) выглядел бы как успешный кик.
    // Статус приходит строкой или числом в зависимости от пути разбора — нормализуем.
    if (Array.isArray(result) && result.length > 0) {
      const entry = result[0] as Record<string, unknown> | null;
      const status = entry?.status;
      if (status !== undefined && String(status) !== '200') {
        throw new Error(`groupParticipantsUpdate(remove) отклонён, статус ${String(status)}`);
      }
    }
  }

  async setAnnouncement(chatJid: string, announcement: boolean): Promise<void> {
    await this.sock.groupSettingUpdate(chatJid, announcement ? 'announcement' : 'not_announcement');
    this.logger.debug({ chat: chatJid, announcement }, 'group setting updated');
  }

  /**
   * JID участников группы в той форме, в которой их адресует группа
   * (в LID-группах — @lid): именно её нужно передавать в mentions.
   */
  async getParticipants(chatJid: string): Promise<string[]> {
    const meta = (await this.sock.groupMetadata(chatJid)) as { participants?: unknown } | null;
    const raw = meta?.participants;
    if (!Array.isArray(raw)) return [];
    const out = new Set<string>();
    for (const p of raw) {
      const id = (p as { id?: unknown } | null)?.id;
      if (typeof id === 'string' && id !== '') out.add(id);
    }
    return [...out];
  }

  /** Закрепить своё сообщение в группе (PinInChat, 7 дней). Требуются права админа. */
  async pinMessage(chatJid: string, messageId: string): Promise<void> {
    await this.sock.sendMessage(chatJid, {
      pin: { remoteJid: chatJid, id: messageId, fromMe: true },
      type: 1, // PinInChat.Type.FOR_ALL
      time: 7 * 24 * 3600,
    });
  }
}
