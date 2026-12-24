/**
 * Матчер стоп-слов. Компилирует список один раз (паттерны могут меняться
 * командами — тогда матчер пересобирается) и быстро проверяет каждый текст.
 *
 * Обычные слова матчатся с «границами слова»: «хам» сработает на «ну ты хам!»,
 * но не на «схема» или «хамовой». Регулярки (isRegex) применяются как есть.
 * Перед матчингом текст нормализуется: вырезаются символы нулевой ширины,
 * которыми разбивают слова для обхода фильтра. Модуль чистый.
 */
import vm from 'node:vm';
const REGEX_SPECIALS = /[.*+?^${}()|[\]\\]/g;
/**
 * Символы нулевой ширины, которыми обходят фильтры слов:
 * ZWSP, ZWNJ, ZWJ, Mongolian vowel separator, Arabic letter mark, WJ, BOM, soft hyphen.
 */
const ZERO_WIDTH_CHARS = /[​‌‍᠎؜⁠﻿­]/g;
/** Неразрывный пробел (NBSP) и узкий NBSP — приводим к обычному, а не вырезаем. */
const NO_BREAK_SPACES = /[  ]/g;
export function escapeRegex(s) {
    return s.replace(REGEX_SPECIALS, '\\$&');
}
/**
 * Нормализация перед матчингом: вырезаем символы нулевой ширины
 * («ха‍м» с ZWJ → «хам»), а неразрывные пробелы заменяем обычными,
 * чтобы слова ни слипались, ни разбивались незаметными символами.
 */
export function stripInvisible(text) {
    return text.replace(ZERO_WIDTH_CHARS, '').replace(NO_BREAK_SPACES, ' ');
}
/** Предел на одну регулярку: «(a+)+$» иначе подвесила бы весь процесс (ReDoS). */
const REGEX_TIMEOUT_MS = 50;
const regexSandbox = vm.createContext({ re: null, text: '' });
const regexScript = new vm.Script('re.test(text)');
/** re.test с ограничением по времени. null — не уложились в лимит. */
function testWithTimeout(re, text) {
    regexSandbox.re = re;
    regexSandbox.text = text;
    try {
        return regexScript.runInContext(regexSandbox, { timeout: REGEX_TIMEOUT_MS });
    }
    catch (err) {
        if (err.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT')
            return null;
        throw err;
    }
}
/** @param onTimeout вызывается, если регулярка не уложилась в лимит (считается несработавшей) */
export function buildWordMatcher(entries, onTimeout) {
    const literals = [];
    const regexes = [];
    const errors = [];
    for (const e of entries) {
        const pattern = e.pattern.trim();
        if (pattern === '')
            continue;
        if (e.isRegex) {
            try {
                regexes.push({ raw: pattern, re: new RegExp(pattern, 'iu') });
            }
            catch (err) {
                errors.push({ pattern, error: err instanceof Error ? err.message : String(err) });
            }
        }
        else {
            literals.push(escapeRegex(stripInvisible(pattern).toLowerCase()));
        }
    }
    let literalRe = null;
    if (literals.length > 0) {
        const uniq = [...new Set(literals)];
        // «Границы слова» для юникода: по краям не должно быть букв/цифр/подчёркивания.
        literalRe = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${uniq.join('|')})(?![\\p{L}\\p{N}_])`, 'iu');
    }
    return {
        active: literalRe !== null || regexes.length > 0,
        errors,
        test(text) {
            if (!text)
                return null;
            // Сначала нормализуем: «ха‍м» с ZWJ должно матчиться как «хам».
            const cleaned = stripInvisible(text);
            if (literalRe) {
                literalRe.lastIndex = 0;
                const m = literalRe.exec(cleaned);
                if (m)
                    return m[0];
            }
            for (const r of regexes) {
                const matched = testWithTimeout(r.re, cleaned);
                if (matched)
                    return r.raw;
                if (matched === null)
                    onTimeout?.(r.raw);
            }
            return null;
        },
    };
}
//# sourceMappingURL=wordMatcher.js.map