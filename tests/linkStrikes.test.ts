import { describe, expect, it } from 'vitest';
import { LinkStrikes } from '../src/middlewares/linkStrikes.js';

describe('LinkStrikes', () => {
  it('накапливает страйки внутри окна', () => {
    const s = new LinkStrikes(1_000);
    expect(s.record('u', 0)).toBe(1);
    expect(s.record('u', 500)).toBe(2);
    expect(s.record('u', 999)).toBe(3);
  });

  it('старые страйки протухают', () => {
    const s = new LinkStrikes(1_000);
    s.record('u', 0);
    s.record('u', 100);
    // t=1_050: окно (50, 1050] — первая запись выкинута
    expect(s.record('u', 1_050)).toBe(2);
  });

  it('reset сбрасывает цикл', () => {
    const s = new LinkStrikes(1_000);
    s.record('u', 0);
    s.record('u', 10);
    s.reset('u');
    expect(s.record('u', 20)).toBe(1);
  });

  it('пользователи изолированы', () => {
    const s = new LinkStrikes(1_000);
    s.record('a', 0);
    expect(s.record('b', 0)).toBe(1);
  });
});
