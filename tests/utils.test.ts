import { describe, expect, it } from 'vitest';
import { dayStamp, jidUser, mentionTag, parsePositiveInt } from '../src/utils.js';

describe('dayStamp', () => {
  it('формат YYYY-MM-DD с нулями', () => {
    expect(dayStamp(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(dayStamp(new Date(2026, 11, 16))).toBe('2026-12-16');
  });
});

describe('parsePositiveInt', () => {
  it('парсит положительные', () => {
    expect(parsePositiveInt('15')).toBe(15);
    expect(parsePositiveInt(' 7 ')).toBe(7);
  });
  it('отклоняет мусор', () => {
    expect(parsePositiveInt('0')).toBeNull();
    expect(parsePositiveInt('-5')).toBeNull();
    expect(parsePositiveInt('3.5')).toBeNull();
    expect(parsePositiveInt('abc')).toBeNull();
    expect(parsePositiveInt(undefined)).toBeNull();
  });
});

describe('jidUser / mentionTag', () => {
  it('отрезает домен', () => {
    expect(jidUser('79991234567@s.whatsapp.net')).toBe('79991234567');
    expect(mentionTag('79991234567@s.whatsapp.net')).toBe('@79991234567');
  });
  it('без домена возвращает как есть', () => {
    expect(jidUser('broadcast')).toBe('broadcast');
  });
});
