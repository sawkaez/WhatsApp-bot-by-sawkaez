/**
 * Матчер стоп-слов. Компилирует список один раз (паттерны могут меняться
 * командами — тогда матчер пересобирается) и быстро проверяет каждый текст.
 *
 * Обычные слова матчатся с «границами слова»: «хам» сработает на «ну ты хам!»,
 * но не на «схема» или «хамовой». Регулярки (isRegex) применяются как есть.
 * Перед матчингом текст нормализуется: вырезаются символы нулевой ширины,
 * которыми разбивают слова для обхода фильтра. Модуль чистый.
 */

export interface BadwordInput {
  pattern: string;
  isRegex: boolean;
}

export interface PatternError {
  pattern: string;
  error: string;
}

export interface CompiledMatcher {
  /** Есть ли хоть один рабочий паттерн. */
  readonly active: boolean;
  /** Регулярки, которые не скомпилировались (пропущены). */
  readonly errors: PatternError[];
  /** Возвращает сработавший паттерн (для сообщения о причине) или null. */
  test(text: string): string | null;
}

const REGEX_SPECIALS = /[.*+?^${}()|[\]\\]/g;

/**
 * Символы нулевой ширины, которыми обходят фильтры слов:
 * ZWSP, ZWNJ, ZWJ, Mongolian vowel separator, Arabic letter mark, WJ, BOM, soft hyphen.
 */
const ZERO_WIDTH_CHARS = /[​‌‍᠎؜⁠﻿­]/g;

/** Неразрывный пробел (NBSP) и узкий NBSP — приводим к обычному, а не вырезаем. */
const NO_BREAK_SPACES = /[  ]/g;

export function escapeRegex(s: string): string {
  return s.replace(REGEX_SPECIALS, '\\$&');
}

/**
 * Нормализация перед матчингом: вырезаем символы нулевой ширины
 * («ха‍м» с ZWJ → «хам»), а неразрывные пробелы заменяем обычными,
 * чтобы слова ни слипались, ни разбивались незаметными символами.
 */
export function stripInvisible(text: string): string {
  return text.replace(ZERO_WIDTH_CHARS, '').replace(NO_BREAK_SPACES, ' ');
}

export function buildWordMatcher(entries: BadwordInput[]): CompiledMatcher {
  const literals: string[] = [];
  const regexes: { raw: string; re: RegExp }[] = [];
  const errors: PatternError[] = [];

  for (const e of entries) {
    const pattern = e.pattern.trim();
    if (pattern === '') continue;
    if (e.isRegex) {
      try {
        regexes.push({ raw: pattern, re: new RegExp(pattern, 'iu') });
      } catch (err) {
        errors.push({ pattern, error: err instanceof Error ? err.message : String(err) });
      }
    } else {
      literals.push(escapeRegex(stripInvisible(pattern).toLowerCase()));
    }
  }

  let literalRe: RegExp | null = null;
  if (literals.length > 0) {
    const uniq = [...new Set(literals)];
    // «Границы слова» для юникода: по краям не должно быть букв/цифр/подчёркивания.
    literalRe = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${uniq.join('|')})(?![\\p{L}\\p{N}_])`, 'iu');
  }

  return {
    active: literalRe !== null || regexes.length > 0,
    errors,
    test(text: string): string | null {
      if (!text) return null;
      // Сначала нормализуем: «ха‍м» с ZWJ должно матчиться как «хам».
      const cleaned = stripInvisible(text);
      if (literalRe) {
        literalRe.lastIndex = 0;
        const m = literalRe.exec(cleaned);
        if (m) return m[0];
      }
      for (const r of regexes) {
        r.re.lastIndex = 0;
        if (r.re.test(cleaned)) return r.raw;
      }
      return null;
    },
  };
}
