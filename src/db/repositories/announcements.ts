import type { DB } from '../connection.js';
import type { Schedule } from '../../announcements/schedule.js';

export type AnnouncementStatus = 'pending' | 'sent' | 'active' | 'paused';

export interface AnnouncementRow {
  id: number;
  title: string;
  content: string;
  /** 'all' или массив JID групп. */
  targetJids: 'all' | string[];
  mentionAll: boolean;
  pinMessage: boolean;
  schedule: Schedule | null;
  status: AnnouncementStatus;
  lastSentAt: number | null;
  createdAt: number;
}

interface RawRow {
  id: number;
  title: string;
  content: string;
  target_jids: string;
  mention_all: number;
  pin_message: number;
  schedule: string | null;
  status: AnnouncementStatus;
  last_sent_at: number | null;
  created_at: number;
}

export interface AnnouncementInput {
  title?: string;
  content: string;
  targetJids: 'all' | string[];
  mentionAll: boolean;
  pinMessage: boolean;
  schedule: Schedule | null;
}

function toRow(r: RawRow): AnnouncementRow {
  let targetJids: 'all' | string[] = r.target_jids === 'all' ? 'all' : [];
  if (r.target_jids !== 'all') {
    try {
      const parsed: unknown = JSON.parse(r.target_jids);
      if (Array.isArray(parsed)) targetJids = parsed.filter((j): j is string => typeof j === 'string');
    } catch {
      /* повреждённая запись не уходит никому: разослать её всем группам было бы хуже */
    }
  }
  let schedule: Schedule | null = null;
  if (r.schedule) {
    try {
      schedule = JSON.parse(r.schedule) as Schedule;
    } catch {
      schedule = null;
    }
  }
  return {
    id: r.id,
    title: r.title,
    content: r.content,
    targetJids,
    mentionAll: r.mention_all === 1,
    pinMessage: r.pin_message === 1,
    schedule,
    status: r.status,
    lastSentAt: r.last_sent_at,
    createdAt: r.created_at,
  };
}

export class AnnouncementsRepo {
  constructor(private readonly db: DB) {}

  create(input: AnnouncementInput, createdAtSec = Math.floor(Date.now() / 1000)): number {
    const status: AnnouncementStatus = input.schedule ? 'active' : 'pending';
    const res = this.db
      .prepare(
        `INSERT INTO announcements (title, content, target_jids, mention_all, pin_message, schedule, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.title ?? '',
        input.content,
        input.targetJids === 'all' ? 'all' : JSON.stringify(input.targetJids),
        input.mentionAll ? 1 : 0,
        input.pinMessage ? 1 : 0,
        input.schedule ? JSON.stringify(input.schedule) : null,
        status,
        createdAtSec,
      );
    return Number(res.lastInsertRowid);
  }

  get(id: number): AnnouncementRow | null {
    const row = this.db.prepare('SELECT * FROM announcements WHERE id = ?').get(id) as
      | RawRow
      | undefined;
    return row ? toRow(row) : null;
  }

  /** Список, свежие первыми. */
  list(limit = 200): AnnouncementRow[] {
    const rows = this.db
      .prepare('SELECT * FROM announcements ORDER BY id DESC LIMIT ?')
      .all(limit) as RawRow[];
    return rows.map(toRow);
  }

  /** Активные регулярные рассылки (для планировщика). */
  listScheduled(): AnnouncementRow[] {
    const rows = this.db
      .prepare("SELECT * FROM announcements WHERE status = 'active' AND schedule IS NOT NULL")
      .all() as RawRow[];
    return rows.map(toRow);
  }

  markSent(id: number, sentAtSec: number): void {
    // Разовое объявление после отправки → 'sent'; регулярное остаётся 'active'.
    this.db
      .prepare(
        `UPDATE announcements
         SET last_sent_at = ?,
             status = CASE WHEN schedule IS NULL THEN 'sent' ELSE status END
         WHERE id = ?`,
      )
      .run(sentAtSec, id);
  }

  setStatus(id: number, status: AnnouncementStatus): void {
    this.db.prepare('UPDATE announcements SET status = ? WHERE id = ?').run(status, id);
  }

  /** Снять с паузы. Отсчёт расписания начинается заново: пропущенное на паузе время не досылается. */
  resume(id: number, status: AnnouncementStatus, nowSec = Math.floor(Date.now() / 1000)): void {
    this.db.prepare('UPDATE announcements SET status = ?, created_at = ? WHERE id = ?').run(status, nowSec, id);
  }

  delete(id: number): boolean {
    return this.db.prepare('DELETE FROM announcements WHERE id = ?').run(id).changes > 0;
  }
}
