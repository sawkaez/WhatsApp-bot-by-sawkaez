import { beforeEach, describe, expect, it } from 'vitest';
import { resolveFaq } from '../src/assistant/faqResolver.js';
import { allowedEdits, levenshtein, similarity, stem, stemTokens, tokenize } from '../src/assistant/textNormalize.js';
import type { FaqEntry } from '../src/db/repositories/faq.js';

describe('textNormalize', () => {
  it('tokenize: lowercase, ё→е, пунктуация как разделитель', () => {
    expect(tokenize('Как вступить в группу?')).toEqual(['как', 'вступить', 'в', 'группу']);
    expect(tokenize('Привет, мир! 123')).toEqual(['привет', 'мир', '123']);
  });

  it('stem режет типичные окончания, не трогает короткие слова', () => {
    expect(stem('вступить')).toBe('вступ');
    expect(stem('группы')).toBe('групп');
    expect(stem('мяу')).toBe('мяу'); // слишком короткое — не режем
  });

  it('levenshtein: базовые случаи и транспозиции', () => {
    expect(levenshtein('кот', 'кот')).toBe(0);
    expect(levenshtein('кот', 'кто')).toBe(1);
    expect(levenshtein('кот', 'ток')).toBe(2); // две замены ИЛИ... проверим транспозицию отдельно
    expect(levenshtein('аб', 'ба')).toBe(1); // транспозиция соседних
    expect(levenshtein('', 'abc')).toBe(3);
  });

  it('levenshtein с maxDistance выходит раньше', () => {
    expect(levenshtein('aaaaaaaaaa', 'bbbbbbbbbb', 2)).toBe(3); // maxDistance+1
  });

  it('similarity в диапазоне 0..1, тождество = 1', () => {
    expect(similarity('привет', 'привет')).toBe(1);
    expect(similarity('', '')).toBe(1);
    const s = similarity('привет', 'привт');
    expect(s).toBeGreaterThan(0.8);
    expect(s).toBeLessThan(1);
  });

  it('allowedEdits: короткие слова — точное совпадение', () => {
    expect(allowedEdits(3)).toBe(0);
    expect(allowedEdits(5)).toBe(1);
    expect(allowedEdits(10)).toBe(2);
  });

  it('stemTokens сочетает токенизацию и стемминг', () => {
    expect(stemTokens('Как вступить в группу?')).toEqual(['как', 'вступ', 'в', 'групп']);
  });
});

describe('faqResolver', () => {
  const faq: FaqEntry[] = [
    { id: 1, chatJid: 'c@g.us', question: 'Как вступить в группу?', answer: 'По ссылке-приглашению от админа.', createdAt: 0 },
    { id: 2, chatJid: 'c@g.us', question: 'Где правила чата?', answer: 'В закреплённом сообщении.', createdAt: 0 },
    { id: 3, chatJid: 'c@g.us', question: 'Когда дедлайн по проекту?', answer: 'Каждую пятницу в 18:00.', createdAt: 0 },
  ];

  it('точное совпадение', () => {
    const m = resolveFaq('Как вступить в группу?', faq);
    expect(m?.entry.id).toBe(1);
    expect(m?.confidence).toBeGreaterThan(0.9);
  });

  it('перефразировка', () => {
    expect(resolveFaq('как мне вступить в группу', faq)?.entry.id).toBe(1);
    expect(resolveFaq('где найти правила чата', faq)?.entry.id).toBe(2);
  });

  it('опечатка не мешает', () => {
    expect(resolveFaq('как вступтить в группу?', faq)?.entry.id).toBe(1);
  });

  it('вопрос вне тематики — null (нет ложных ответов)', () => {
    expect(resolveFaq('какая завтра погода в мадриде', faq)).toBeNull();
  });

  it('близкие, но разные вопросы не склеиваются («вступить» vs «выйти»)', () => {
    const two: FaqEntry[] = [
      { id: 1, chatJid: 'c', question: 'Как вступить в группу', answer: 'A', createdAt: 0 },
      { id: 2, chatJid: 'c', question: 'Как выйти из группы', answer: 'B', createdAt: 0 },
    ];
    expect(resolveFaq('как выйти из группы', two)?.entry.id).toBe(2);
    expect(resolveFaq('как вступить', two)?.entry.id).toBe(1);
  });

  it('пустой запрос или пустая база — null', () => {
    expect(resolveFaq('', faq)).toBeNull();
    expect(resolveFaq('как дела', [])).toBeNull();
  });

  it('порог можно ужесточить', () => {
    const strict = resolveFaq('как мне вступить в группу', faq, { threshold: 0.99 });
    expect(strict).toBeNull(); // перефразировка не дотягивает до 0.99
  });
});
