import { pino, type Logger } from 'pino';
import type { GroupGateway } from '../src/ports.js';

export function silentLogger(): Logger {
  return pino({ level: 'silent' });
}

/** Фейковый шлюз группы: записывает все вызовы, умеет «падать» по требованию теста. */
export class FakeGateway implements GroupGateway {
  sent: { chatJid: string; text: string; mentions?: string[] }[] = [];
  deleted: { chatJid: string; messageId: string; senderJid: string; fromMe: boolean }[] = [];
  removed: { chatJid: string; userJid: string }[] = [];
  announcementCalls: { chatJid: string; value: boolean }[] = [];
  pinned: { chatJid: string; messageId: string }[] = [];
  /** Участники по группам (для mention_all). */
  participants = new Map<string, string[]>();

  failRemove = false;
  failDelete = false;
  failAnnouncement = false;
  failSend = false;
  failPin = false;
  failParticipants = false;

  private sendSeq = 0;

  async sendText(chatJid: string, text: string, mentions?: string[]): Promise<string | null> {
    if (this.failSend) throw new Error('send failed');
    this.sent.push({ chatJid, text, mentions });
    return `fake-${++this.sendSeq}`;
  }

  async deleteMessage(chatJid: string, messageId: string, senderJid: string, fromMe: boolean): Promise<void> {
    if (this.failDelete) throw new Error('delete failed');
    this.deleted.push({ chatJid, messageId, senderJid, fromMe });
  }

  async removeParticipant(chatJid: string, userJid: string): Promise<void> {
    if (this.failRemove) throw new Error('remove failed: not-authorized');
    this.removed.push({ chatJid, userJid });
  }

  async setAnnouncement(chatJid: string, announcement: boolean): Promise<void> {
    if (this.failAnnouncement) throw new Error('setting failed');
    this.announcementCalls.push({ chatJid, value: announcement });
  }

  async getParticipants(chatJid: string): Promise<string[]> {
    if (this.failParticipants) throw new Error('metadata failed');
    return this.participants.get(chatJid) ?? [];
  }

  async pinMessage(chatJid: string, messageId: string): Promise<void> {
    if (this.failPin) throw new Error('pin failed: not-authorized');
    this.pinned.push({ chatJid, messageId });
  }

  /** Все отправленные тексты одной строкой — для contains-assertions. */
  sentText(): string {
    return this.sent.map((s) => s.text).join('\n');
  }
}
