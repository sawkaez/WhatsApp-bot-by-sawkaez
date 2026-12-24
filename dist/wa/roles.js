import { isLidJid, isPnJid, jidMatch } from './jids.js';
function toParticipant(raw) {
    if (typeof raw !== 'object' || raw === null)
        return null;
    const r = raw;
    if (typeof r.id !== 'string' || r.id === '')
        return null;
    // v7 возвращает админство в двух формах: admin-строкой и булевыми isAdmin/isSuperAdmin.
    const admin = r.admin === 'admin' || r.admin === 'superadmin'
        ? r.admin
        : r.isSuperAdmin === true
            ? 'superadmin'
            : r.isAdmin === true
                ? 'admin'
                : null;
    const phoneNumber = typeof r.phoneNumber === 'string' && r.phoneNumber !== '' ? r.phoneNumber : null;
    const lid = typeof r.lid === 'string' && r.lid !== '' ? r.lid : null;
    return { id: r.id, admin, phoneNumber, lid };
}
function parseParticipants(meta) {
    const rawList = meta?.participants;
    if (!Array.isArray(rawList))
        return [];
    return rawList.map(toParticipant).filter((p) => p !== null);
}
/**
 * Роли участников группы поверх кэша метаданных (groupMetadata — дорогой запрос).
 * При ошибке запроса отдаём протухший кэш, а без него — «не админ» (безопасное
 * умолчание: лучше пропустить нарушение, чем наказать админа из-за глюка сети).
 */
export class BaileysChatRoles {
    deps;
    constructor(deps) {
        this.deps = deps;
    }
    /** Сброс кэша (например, при изменении состава группы). */
    invalidate(chatJid) {
        this.deps.cache.invalidate(chatJid);
    }
    async participants(chatJid) {
        const fresh = this.deps.cache.getFresh(chatJid);
        if (fresh !== undefined)
            return parseParticipants(fresh);
        if (this.deps.cache.recentlyFailed(chatJid))
            return this.staleParticipants(chatJid);
        try {
            const meta = await this.deps.fetchMetadata(chatJid);
            this.deps.cache.set(chatJid, meta);
            const list = parseParticipants(meta);
            this.harvestMappings(list);
            return list;
        }
        catch (err) {
            this.deps.logger.warn({ err, chat: chatJid }, 'groupMetadata failed');
            // Неудачу помечаем отдельно, а не пустым списком участников: тот же кэш читает
            // Baileys и разослал бы сообщение «никому».
            this.deps.cache.noteFailure(chatJid);
            return this.staleParticipants(chatJid);
        }
    }
    /** Протухший кэш лучше, чем ничего; без него — «никто не админ». */
    staleParticipants(chatJid) {
        const stale = this.deps.cache.getStale(chatJid);
        return stale !== undefined ? parseParticipants(stale) : [];
    }
    /** Пары lid↔pn из метаданных группы складываем в резолвер. */
    harvestMappings(list) {
        const repo = this.deps.lidMappings;
        if (!repo)
            return;
        for (const p of list) {
            if (p.lid && p.phoneNumber)
                repo.upsert(p.lid, p.phoneNumber);
            if (isLidJid(p.id) && p.phoneNumber)
                repo.upsert(p.id, p.phoneNumber);
            if (p.lid && isPnJid(p.id))
                repo.upsert(p.lid, p.id);
        }
    }
    /** Совпадение участника с JID: по id, PN-форме или LID-форме. */
    matches(p, jid) {
        return (jidMatch(p.id, jid) ||
            (p.phoneNumber !== null && jidMatch(p.phoneNumber, jid)) ||
            (p.lid !== null && jidMatch(p.lid, jid)));
    }
    async isGroupAdmin(chatJid, userJid) {
        const list = await this.participants(chatJid);
        const candidates = this.deps.lidMappings?.aliases(userJid) ?? [userJid];
        return list.some((p) => p.admin !== null && candidates.some((c) => this.matches(p, c)));
    }
    async isBotAdmin(chatJid) {
        const list = await this.participants(chatJid);
        return list.some((p) => p.admin !== null &&
            (this.deps.identity.isSelf(p.id) ||
                (p.phoneNumber !== null && this.deps.identity.isSelf(p.phoneNumber)) ||
                (p.lid !== null && this.deps.identity.isSelf(p.lid))));
    }
}
//# sourceMappingURL=roles.js.map