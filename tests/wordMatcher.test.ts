import { describe, expect, it } from 'vitest';
import { buildWordMatcher } from '../src/filters/wordMatcher.js';

describe('buildWordMatcher: обычные слова', () => {
  const m = buildWordMatcher([{ pattern: 'хам', isRegex: false }]);

  it('срабатывает на точное слово в любом регистре', () => {
    expect(m.test('Ну ты ХАМ!')).toBe('ХАМ');
    expect(m.test('хам')).toBe('хам');
  });

  it('не срабатывает на подстроку внутри другого слова', () => {
    expect(m.test('схема работы')).toBeNull();
    expect(m.test('хамовой кран')).toBeNull();
    expect(m.test('РОХАММА')).toBeNull();
  });

  it('возвращает null для пустого текста', () => {
    expect(m.test('')).toBeNull();
  });
});

describe('buildWordMatcher: несколько слов и фразы', () => {
  const m = buildWordMatcher([
    { pattern: 'козёл', isRegex: false },
    { pattern: 'плохое слово', isRegex: false },
  ]);

  it('ловит любое из слов', () => {
    expect(m.test('ты козёл')).toBe('козёл');
  });

  it('ловит многословную фразу целиком (возвращает всю фразу)', () => {
    expect(m.test('это плохое слово говорить нельзя')).toBe('плохое слово');
  });

  it('фраза не срабатывает, если слова разнесены', () => {
    expect(m.test('плохое настроение и слово за слово')).toBeNull();
  });
});

describe('buildWordMatcher: спецсимволы в обычных словах', () => {
  it('c++ не ломает компиляцию и матчится буквально', () => {
    const m = buildWordMatcher([{ pattern: 'c++', isRegex: false }]);
    expect(m.errors).toEqual([]);
    expect(m.test('я люблю c++ больше')).toBe('c++');
  });

  it('regex-спецсимволы в литерале экранируются', () => {
    const m = buildWordMatcher([{ pattern: 'price(0)', isRegex: false }]);
    expect(m.test('смотри price(0)')).toBe('price(0)');
    expect(m.test('смотри price0')).toBeNull();
  });
});

describe('buildWordMatcher: регулярки', () => {
  it('regex-паттерн применяется как есть', () => {
    const m = buildWordMatcher([{ pattern: '\\d{16}', isRegex: true }]);
    expect(m.test('карта 1234567890123456')).toBe('\\d{16}');
    expect(m.test('коротко 12345')).toBeNull();
  });

  it('битая регулярка попадает в errors и пропускается', () => {
    const m = buildWordMatcher([
      { pattern: '([', isRegex: true },
      { pattern: 'хам', isRegex: false },
    ]);
    expect(m.errors).toHaveLength(1);
    expect(m.errors[0]!.pattern).toBe('([');
    expect(m.active).toBe(true); // литерал остался рабочим
    expect(m.test('хам')).toBe('хам');
  });

  it('только битая регулярка — матчер неактивен, но не падает', () => {
    const m = buildWordMatcher([{ pattern: '(', isRegex: true }]);
    expect(m.active).toBe(false);
    expect(m.test('что угодно')).toBeNull();
  });
});

describe('buildWordMatcher: обход невидимыми символами', () => {
  const m = buildWordMatcher([{ pattern: 'хам', isRegex: false }]);

  it('ZWSP/ZWJ/BOM/soft hyphen внутри слова не спасают от фильтра', () => {
    expect(m.test('ха​м')).toBe('хам');
    expect(m.test('ха‍м')).toBe('хам');
    expect(m.test('х﻿ам')).toBe('хам');
    expect(m.test('ха­м')).toBe('хам');
  });

  it('неразрывный пробел считается обычным', () => {
    const m2 = buildWordMatcher([{ pattern: 'плохое слово', isRegex: false }]);
    expect(m2.test('это плохое слово')).toBe('плохое слово');
  });
});

describe('buildWordMatcher: краевые случаи', () => {
  it('пустой список — неактивен', () => {
    const m = buildWordMatcher([]);
    expect(m.active).toBe(false);
    expect(m.test('хам')).toBeNull();
  });

  it('пустые паттерны игнорируются', () => {
    const m = buildWordMatcher([{ pattern: '   ', isRegex: false }]);
    expect(m.active).toBe(false);
  });
});
