import { describe, expect, it } from 'vitest';
import { isDue, nextRunAfter, parseSchedule } from '../src/announcements/schedule.js';

describe('parseSchedule', () => {
  it('время без дней — ежедневно', () => {
    expect(parseSchedule('09:30')).toEqual({ time: '09:30', days: [] });
    expect(parseSchedule('9:05')).toEqual({ time: '09:05', days: [] });
  });

  it('явное «daily»/«ежедневно»', () => {
    expect(parseSchedule('10:00 daily')).toEqual({ time: '10:00', days: [] });
    expect(parseSchedule('10:00 ежедневно')).toEqual({ time: '10:00', days: [] });
  });

  it('дни списком и диапазоном', () => {
    expect(parseSchedule('09:00 пн,ср,пт')).toEqual({ time: '09:00', days: [1, 3, 5] });
    expect(parseSchedule('09:00 пн-пт')).toEqual({ time: '09:00', days: [1, 2, 3, 4, 5] });
    expect(parseSchedule('22:00 сб,вс')).toEqual({ time: '22:00', days: [0, 6] });
  });

  it('английские алиасы тоже работают', () => {
    expect(parseSchedule('08:00 mon,wed')).toEqual({ time: '08:00', days: [1, 3] });
  });

  it('диапазон через воскресенье (пт-пн → 5,6,0,1)', () => {
    expect(parseSchedule('20:00 пт-пн')).toEqual({ time: '20:00', days: [0, 1, 5, 6] });
  });

  it('мусор — null', () => {
    expect(parseSchedule('')).toBeNull();
    expect(parseSchedule('25:00')).toBeNull();
    expect(parseSchedule('10:61')).toBeNull();
    expect(parseSchedule('десять утра')).toBeNull();
    expect(parseSchedule('09:00 пнд')).toBeNull(); // нет такого дня
  });
});

describe('isDue', () => {
  const daily = { time: '09:00', days: [] };
  // 2026-12-16 — среда
  const at = (h: number, m: number, dayOffset = 0): Date => {
    const d = new Date(2026, 11, 16 + dayOffset, h, m, 0);
    return d;
  };

  it('не срабатывает до назначенного времени', () => {
    expect(isDue(daily, at(8, 59), null)).toBe(false);
  });

  it('срабатывает в назначенный момент и позже в тот же день', () => {
    expect(isDue(daily, at(9, 0), null)).toBe(true);
    expect(isDue(daily, at(9, 30), null)).toBe(true);
    expect(isDue(daily, at(18, 0), null)).toBe(true);
  });

  it('не срабатывает дважды в день, если уже отправляли в слоте или позже', () => {
    const sentAt = Math.floor(at(9, 5).getTime() / 1000);
    expect(isDue(daily, at(10, 0), sentAt)).toBe(false);
  });

  it('срабатывает на следующий день, даже если вчера отправка была позже по времени суток', () => {
    const sentYesterday = Math.floor(at(18, 0, -1).getTime() / 1000);
    expect(isDue(daily, at(9, 0), sentYesterday)).toBe(true);
  });

  it('дни недели соблюдаются', () => {
    const monWed = { time: '09:00', days: [1, 3] }; // пн, ср
    expect(isDue(monWed, at(10, 0), null)).toBe(true); // среда
    const thursday = new Date(2026, 11, 17, 10, 0); // четверг
    expect(isDue(monWed, thursday, null)).toBe(false);
  });
});

describe('nextRunAfter', () => {
  it('ежедневное: сегодня позже, если время ещё не прошло', () => {
    const now = new Date(2026, 11, 16, 8, 0);
    const next = nextRunAfter({ time: '09:30', days: [] }, now);
    expect(next?.getDate()).toBe(16);
    expect(next?.getHours()).toBe(9);
  });

  it('ежедневное: завтра, если время сегодня уже прошло', () => {
    const now = new Date(2026, 11, 16, 10, 0);
    const next = nextRunAfter({ time: '09:30', days: [] }, now);
    expect(next?.getDate()).toBe(17);
  });

  it('по дням: ближайший подходящий день', () => {
    const now = new Date(2026, 11, 16, 10, 0); // среда
    const next = nextRunAfter({ time: '09:00', days: [5] }, now); // только пятница
    expect(next?.getDay()).toBe(5);
    expect(next?.getDate()).toBe(18);
  });
});
