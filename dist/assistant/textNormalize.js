/**
 * Нормализация русского текста и меры схожести для помощника. Чистый модуль.
 */
const RU_WORD_RE = /[0-9a-zа-яё]+/giu;
/** Русские гласные — для «бедности согласных» (ловля опечаток с пропущенной гласной). */
const RU_VOWELS = /[аеёиоуыэюя]/g;
/**
 * Токенизация: lowercase, ё→е, пунктуация как разделитель, стоп-слова не выкидываем
 * (вопросы «как вступить» и «как выйти» должны различаться).
 */
export function tokenize(text) {
    const lowered = text.toLowerCase().replace(/ё/g, 'е');
    const out = [];
    RU_WORD_RE.lastIndex = 0;
    let m;
    while ((m = RU_WORD_RE.exec(lowered)) !== null)
        out.push(m[0]);
    return out;
}
/**
 * Грубый стемминг для русского/английского: отрезает типичные окончания.
 * Намеренно консервативный — лучше недо-стеммить, чем склеить разные слова.
 */
export function stem(word) {
    let w = word;
    // Порядок важен: сначала длинные суффиксы.
    const suffixes = [
        'иями', 'ями', 'ами', 'иях', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими',
        'иям', 'оями', 'ия', 'ые', 'ие', 'ых', 'их', 'ой', 'ей', 'ий', 'ый',
        'ать', 'ять', 'еть', 'уть', 'ыть', 'ить',
        'ам', 'ям', 'ах', 'ях', 'ов', 'ев', 'ей', 'ою', 'ею',
        'ом', 'ем', 'ым', 'им', 'ую', 'юю', 'ую', 'ая', 'яя', 'ое', 'ее',
        'а', 'я', 'о', 'е', 'у', 'ю', 'ы', 'и', 'ь',
        'es', 'ed', 'ing', 's',
    ];
    for (const suf of suffixes) {
        if (w.length - suf.length >= 3 && w.endsWith(suf)) {
            w = w.slice(0, -suf.length);
            break;
        }
    }
    return w;
}
/** Стеммированные токены текста. */
export function stemTokens(text) {
    return tokenize(text).map(stem);
}
/** «Скелет» слова без гласных — устойчив к опечаткам в гласных («привт» → «првт»). */
export function consonantSkeleton(word) {
    return word.replace(RU_VOWELS, '');
}
/**
 * Расстояние Дамерау—Левенштейна (с транспозициями соседних символов).
 * O(n·m), с ранним выходом по maxDistance.
 */
export function levenshtein(a, b, maxDistance = Infinity) {
    if (a === b)
        return 0;
    const la = a.length;
    const lb = b.length;
    if (la === 0)
        return lb <= maxDistance ? lb : maxDistance + 1;
    if (lb === 0)
        return la <= maxDistance ? la : maxDistance + 1;
    if (Math.abs(la - lb) > maxDistance)
        return maxDistance + 1;
    let prev = new Array(lb + 1);
    let prevPrev = new Array(lb + 1);
    for (let j = 0; j <= lb; j++)
        prev[j] = j;
    for (let i = 1; i <= la; i++) {
        const cur = new Array(lb + 1);
        cur[0] = i;
        let rowMin = cur[0];
        for (let j = 1; j <= lb; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            let val = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
            // транспозиция соседних
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                val = Math.min(val, prevPrev[j - 2] + 1);
            }
            cur[j] = val;
            if (val < rowMin)
                rowMin = val;
        }
        if (rowMin > maxDistance)
            return maxDistance + 1;
        prevPrev = prev;
        prev = cur;
    }
    return prev[lb];
}
/** Схожесть 0..1 по Дамерау—Левенштейну. */
export function similarity(a, b) {
    const maxLen = Math.max(a.length, b.length);
    if (maxLen === 0)
        return 1;
    const dist = levenshtein(a, b);
    return 1 - dist / maxLen;
}
/** Допустимая ошибка по длине слова: короткие слова должны совпадать точнее. */
export function allowedEdits(wordLength) {
    if (wordLength <= 4)
        return 0;
    if (wordLength <= 7)
        return 1;
    return 2;
}
//# sourceMappingURL=textNormalize.js.map