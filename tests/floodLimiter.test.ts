import { describe, expect, it } from 'vitest';
import { FloodLimiter } from '../src/middlewares/floodLimiter.js';

describe('FloodLimiter', () => {
  it('считает сообщения внутри окна (включая текущее)', () => {
    const l = new FloodLimiter(10_000, 60_000);
    expect(l.record('k', 0)).toBe(1);
    expect(l.record('k', 5_000)).toBe(2);
    expect(l.record('k', 9_999)).toBe(3);
  });

  it('сообщения за пределами окна не считаются', () => {
    const l = new FloodLimiter(10_000, 60_000);
    l.record('k', 0);
    l.record('k', 1_000);
    // t=11_001: окно (1_001, 11_001] — первые два протухли
    expect(l.record('k', 11_001)).toBe(1);
  });

  it('граница окна: сообщение ровно на cutoff не входит', () => {
    const l = new FloodLimiter(10_000, 60_000);
    l.record('k', 0);
    expect(l.record('k', 10_000)).toBe(1); // 0 <= 10_000-10_000 → выкинут
  });

  it('ключи изолированы друг от друга', () => {
    const l = new FloodLimiter(10_000, 60_000);
    l.record('a', 0);
    l.record('a', 100);
    expect(l.record('b', 200)).toBe(1);
    expect(l.record('a', 300)).toBe(3);
  });

  it('reset обнуляет счётчик ключа', () => {
    const l = new FloodLimiter(10_000, 60_000);
    l.record('k', 0);
    l.record('k', 100);
    l.reset('k');
    expect(l.record('k', 200)).toBe(1);
  });

  it('sweep вычищает протухшие ключи из памяти', () => {
    const l = new FloodLimiter(10, 50);
    l.record('k1', 100); // первый вызов инициирует sweep
    l.record('k2', 200); // 200-100 >= 50 → sweep: k1 (ts=100, cutoff=190) вычищен
    expect(l.size).toBe(1);
  });

  it('регрессия таймстемпа не схлопывает окно (переупорядоченная доставка)', () => {
    const l = new FloodLimiter(10_000, 60_000);
    l.record('k', 5_000);
    l.record('k', 5_100);
    // пришло «старое» сообщение (timestamp меньше предыдущих) — клампится
    expect(l.record('k', 100)).toBe(3);
  });
});
