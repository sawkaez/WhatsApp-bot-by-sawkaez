/**
 * Расписание регулярных рассылок. Чистый модуль.
 * Формат: время «HH:MM» + дни недели (0=воскресенье … 6=суббота, как Date.getDay()).
 */
const DAY_ALIASES = {
    вс: 0, воскресенье: 0, sun: 0,
    пн: 1, понедельник: 1, mon: 1,
    вт: 2, вторник: 2, tue: 2,
    ср: 3, среда: 3, среды: 3, wed: 3,
    чт: 4, четверг: 4, thu: 4,
    пт: 5, пятница: 5, пятницы: 5, fri: 5,
    сб: 6, суббота: 6, sat: 6,
};
/**
 * Парсит «HH:MM [дни]» → Schedule. Дни: «пн,ср,пт», «пн-пт», «daily» (или отсутствуют).
 * Возвращает null при невалидном вводе.
 */
export function parseSchedule(input) {
    const trimmed = input.trim();
    const m = /^(\d{1,2}):(\d{2})(?:\s+(.+))?$/.exec(trimmed);
    if (!m)
        return null;
    const hh = Number(m[1]);
    const mm = Number(m[2]);
    if (hh > 23 || mm > 59)
        return null;
    const time = `${String(hh).padStart(2, '0')}:${m[2]}`;
    const daysPart = m[3]?.trim().toLowerCase();
    if (!daysPart || daysPart === 'daily' || daysPart === 'ежедневно' || daysPart === 'каждый день') {
        return { time, days: [] };
    }
    const days = new Set();
    for (const token of daysPart.split(/[,\s]+/).filter(Boolean)) {
        const range = /^(\D+)-(\D+)$/.exec(token);
        if (range) {
            const from = DAY_ALIASES[range[1]];
            const to = DAY_ALIASES[range[2]];
            if (from === undefined || to === undefined)
                return null;
            // пн-пт → 1..5; поддержим и «переход через воскресенье» (пт-пн → 5,6,0,1)
            let d = from;
            for (;;) {
                days.add(d);
                if (d === to)
                    break;
                d = (d + 1) % 7;
            }
            continue;
        }
        const day = DAY_ALIASES[token];
        if (day === undefined)
            return null;
        days.add(day);
    }
    return { time, days: [...days].sort((a, b) => a - b) };
}
/**
 * Должно ли расписание сработать в момент now, если последняя отправка была lastSentAt
 * (unix-сек; null — ни разу). Для ещё не отправлявшихся передавайте время создания: слот,
 * прошедший до создания, пропускается до следующего дня. Локальное время сервера.
 */
export function isDue(schedule, now, lastSentAtSec) {
    const [hh, mm] = schedule.time.split(':').map(Number);
    const day = now.getDay();
    if (schedule.days.length > 0 && !schedule.days.includes(day))
        return false;
    if (now.getHours() < hh)
        return false;
    if (now.getHours() === hh && now.getMinutes() < mm)
        return false;
    // Уже отправляли сегодня в этот слот (или позже)?
    if (lastSentAtSec !== null) {
        const last = new Date(lastSentAtSec * 1000);
        const sameDay = last.getFullYear() === now.getFullYear() &&
            last.getMonth() === now.getMonth() &&
            last.getDate() === now.getDate();
        if (sameDay) {
            const lastMinutes = last.getHours() * 60 + last.getMinutes();
            if (lastMinutes >= hh * 60 + mm)
                return false;
        }
    }
    return true;
}
/** Ближайшее будущее срабатывание (для отображения в панели). Грубая оценка вперёд на 8 суток. */
export function nextRunAfter(schedule, now) {
    for (let offsetDays = 0; offsetDays < 8; offsetDays++) {
        const candidate = new Date(now);
        candidate.setDate(candidate.getDate() + offsetDays);
        const [hh, mm] = schedule.time.split(':').map(Number);
        candidate.setHours(hh, mm, 0, 0);
        if (candidate.getTime() <= now.getTime())
            continue;
        if (schedule.days.length > 0 && !schedule.days.includes(candidate.getDay()))
            continue;
        return candidate;
    }
    return null;
}
//# sourceMappingURL=schedule.js.map