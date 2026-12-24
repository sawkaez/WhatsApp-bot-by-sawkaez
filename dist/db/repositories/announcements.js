function toRow(r) {
    let targetJids = r.target_jids === 'all' ? 'all' : [];
    if (r.target_jids !== 'all') {
        try {
            const parsed = JSON.parse(r.target_jids);
            if (Array.isArray(parsed))
                targetJids = parsed.filter((j) => typeof j === 'string');
        }
        catch {
            /* повреждённая запись не уходит никому: разослать её всем группам было бы хуже */
        }
    }
    let schedule = null;
    if (r.schedule) {
        try {
            schedule = JSON.parse(r.schedule);
        }
        catch {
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
    db;
    constructor(db) {
        this.db = db;
    }
    create(input, createdAtSec = Math.floor(Date.now() / 1000)) {
        const status = input.schedule ? 'active' : 'pending';
        const res = this.db
            .prepare(`INSERT INTO announcements (title, content, target_jids, mention_all, pin_message, schedule, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(input.title ?? '', input.content, input.targetJids === 'all' ? 'all' : JSON.stringify(input.targetJids), input.mentionAll ? 1 : 0, input.pinMessage ? 1 : 0, input.schedule ? JSON.stringify(input.schedule) : null, status, createdAtSec);
        return Number(res.lastInsertRowid);
    }
    get(id) {
        const row = this.db.prepare('SELECT * FROM announcements WHERE id = ?').get(id);
        return row ? toRow(row) : null;
    }
    /** Список, свежие первыми. */
    list(limit = 200) {
        const rows = this.db
            .prepare('SELECT * FROM announcements ORDER BY id DESC LIMIT ?')
            .all(limit);
        return rows.map(toRow);
    }
    /** Активные регулярные рассылки (для планировщика). */
    listScheduled() {
        const rows = this.db
            .prepare("SELECT * FROM announcements WHERE status = 'active' AND schedule IS NOT NULL")
            .all();
        return rows.map(toRow);
    }
    markSent(id, sentAtSec) {
        // Разовое объявление после отправки → 'sent'; регулярное остаётся 'active'.
        this.db
            .prepare(`UPDATE announcements
         SET last_sent_at = ?,
             status = CASE WHEN schedule IS NULL THEN 'sent' ELSE status END
         WHERE id = ?`)
            .run(sentAtSec, id);
    }
    setStatus(id, status) {
        this.db.prepare('UPDATE announcements SET status = ? WHERE id = ?').run(status, id);
    }
    /** Снять с паузы. Отсчёт расписания начинается заново: пропущенное на паузе время не досылается. */
    resume(id, status, nowSec = Math.floor(Date.now() / 1000)) {
        this.db.prepare('UPDATE announcements SET status = ?, created_at = ? WHERE id = ?').run(status, nowSec, id);
    }
    delete(id) {
        return this.db.prepare('DELETE FROM announcements WHERE id = ?').run(id).changes > 0;
    }
}
//# sourceMappingURL=announcements.js.map