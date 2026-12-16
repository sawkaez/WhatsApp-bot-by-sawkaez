import type { FaqEntry } from '../db/repositories/faq.js';
import { allowedEdits, levenshtein, similarity, stem, stemTokens, tokenize } from './textNormalize.js';

/**
 * Нечёткий резолвер FAQ. Полностью локальный: нормализация + стемминг +
 * Дамерау—Левенштейн по словам с допуском опечаток по длине слова.
 */

export interface FaqMatch {
  entry: FaqEntry;
  /** 0..1 — уверенность совпадения. */
  confidence: number;
  /** Совпавший вопрос (как задан). */
  question: string;
}

export interface FaqResolverOptions {
  /** Минимальная уверенность для ответа. */
  threshold?: number;
}

/** Похожи ли два слова: точное/стемм-равенство, либо Левенштейн в допуске длины. */
function wordsMatch(a: string, b: string): boolean {
  if (a === b) return true;
  const sa = stem(a);
  const sb = stem(b);
  if (sa === sb) return true;
  const dist = levenshtein(a, b, allowedEdits(Math.max(a.length, b.length)));
  return dist <= allowedEdits(Math.max(a.length, b.length));
}

/** Доля слов `from`, имеющих нечёткое совпадение среди слов `inTokens` (0..1). */
function coverage(fromTokens: string[], inTokens: string[]): number {
  if (fromTokens.length === 0) return 0;
  let hit = 0;
  for (const t of fromTokens) {
    if (inTokens.some((q) => wordsMatch(t, q))) hit++;
  }
  return hit / fromTokens.length;
}

/**
 * Найти лучший ответ. Возвращает null, если лучшая уверенность ниже порога.
 * Оценка = 0.45 · полнота (слова вопроса из базы, найденные в запросе)
 *        + 0.20 · точность (слова запроса, покрытые вопросом)
 *        + 0.35 · схожесть нормализованных строк.
 * Полнота важнее точности: вопрос из FAQ обычно короче пользовательского.
 */
export function resolveFaq(
  query: string,
  entries: FaqEntry[],
  opts: FaqResolverOptions = {},
): FaqMatch | null {
  const threshold = opts.threshold ?? 0.55;
  const qTokens = tokenize(query);
  if (qTokens.length === 0 || entries.length === 0) return null;
  const qNorm = qTokens.join(' ');

  let best: FaqMatch | null = null;
  for (const entry of entries) {
    const eTokens = tokenize(entry.question);
    const eNorm = eTokens.join(' ');
    if (eTokens.length === 0) continue;
    const recall = coverage(eTokens, qTokens);
    const precision = coverage(qTokens, eTokens);
    const sim = similarity(qNorm, eNorm);
    const confidence = 0.45 * recall + 0.2 * precision + 0.35 * sim;
    if (best === null || confidence > best.confidence) {
      best = { entry, confidence, question: entry.question };
    }
  }
  return best !== null && best.confidence >= threshold ? best : null;
}
