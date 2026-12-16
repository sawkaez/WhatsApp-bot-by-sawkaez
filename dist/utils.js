/** Локальная дата в формате YYYY-MM-DD — ключ для дневной статистики. */
export function dayStamp(d = new Date()) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}
/** Парсит положительное целое (для «!mute 15»); null — если мусор. */
export function parsePositiveInt(raw) {
    if (!raw)
        return null;
    if (!/^\d+$/.test(raw.trim()))
        return null;
    const n = Number.parseInt(raw, 10);
    return Number.isFinite(n) && n > 0 ? n : null;
}
/** Визуальный идентификатор JID для логов: отрезает доменную часть. */
export function jidUser(jid) {
    const at = jid.indexOf('@');
    return at === -1 ? jid : jid.slice(0, at);
}
/** Текст упоминания для сообщения: «@79991234567». Требует jid в массиве mentions. */
export function mentionTag(jid) {
    return `@${jidUser(jid)}`;
}
//# sourceMappingURL=utils.js.map