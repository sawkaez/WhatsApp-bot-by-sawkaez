import { describe, expect, it } from 'vitest';
import { Cooldown } from '../src/middlewares/cooldown.js';

describe('Cooldown', () => {
  it('первый вызов по ключу всегда готов', () => {
    const c = new Cooldown(1_000);
    expect(c.ready('k', 0)).toBe(true);
  });

  it('блокирует повтор до конца окна', () => {
    const c = new Cooldown(1_000);
    c.ready('k', 0);
    expect(c.ready('k', 999)).toBe(false);
    expect(c.ready('k', 1_000)).toBe(true); // граница окна — готов
  });

  it('ключи независимы', () => {
    const c = new Cooldown(1_000);
    c.ready('a', 0);
    expect(c.ready('b', 0)).toBe(true);
  });

  it('reset освобождает ключ', () => {
    const c = new Cooldown(1_000);
    c.ready('k', 0);
    c.reset('k');
    expect(c.ready('k', 10)).toBe(true);
  });
});
