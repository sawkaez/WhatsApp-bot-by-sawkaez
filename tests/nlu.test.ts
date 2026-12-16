import { describe, expect, it } from 'vitest';
import { parseNlu } from '../src/assistant/nlu.js';

describe('parseNlu: переключатели', () => {
  it('включение/выключение анти-ссылок', () => {
    expect(parseNlu('включи антиссылки')).toEqual({ kind: 'toggle', feature: 'antilink', value: true });
    expect(parseNlu('включи антилинк')).toEqual({ kind: 'toggle', feature: 'antilink', value: true });
    expect(parseNlu('выключи ссылки')).toEqual({ kind: 'toggle', feature: 'antilink', value: false });
    expect(parseNlu('отключи анти-ссылки')).toEqual({ kind: 'toggle', feature: 'antilink', value: false });
  });

  it('включение/выключение анти-спама', () => {
    expect(parseNlu('включи антиспам')).toEqual({ kind: 'toggle', feature: 'antispam', value: true });
    expect(parseNlu('выключи спам')).toEqual({ kind: 'toggle', feature: 'antispam', value: false });
    expect(parseNlu('убери флуд-контроль')).toEqual({ kind: 'toggle', feature: 'antispam', value: false });
  });

  it('приветствия', () => {
    expect(parseNlu('включи приветствия')).toEqual({ kind: 'toggle', feature: 'welcome', value: true });
    expect(parseNlu('выключи велком')).toEqual({ kind: 'toggle', feature: 'welcome', value: false });
  });

  it('порядок слов не важен', () => {
    expect(parseNlu('антиссылки включи')).toEqual({ kind: 'toggle', feature: 'antilink', value: true });
  });

  it('противоречие «включи и выключи» — выключаем (безопаснее)', () => {
    const r = parseNlu('включи выключи антиспам');
    expect(r).toEqual({ kind: 'toggle', feature: 'antispam', value: false });
  });
});

describe('parseNlu: стоп-слова', () => {
  it('добавление', () => {
    expect(parseNlu('добавь стоп-слово казино')).toEqual({ kind: 'addword', word: 'казино' });
    expect(parseNlu('добавь слово казино')).toEqual({ kind: 'addword', word: 'казино' });
    expect(parseNlu('внеси казино в стоп-слова')).toEqual({ kind: 'addword', word: 'казино' });
  });

  it('удаление', () => {
    expect(parseNlu('удали стоп-слово казино')).toEqual({ kind: 'delword', word: 'казино' });
    expect(parseNlu('убери слово казино')).toEqual({ kind: 'delword', word: 'казино' });
  });

  it('без слова-мишени — unknown', () => {
    expect(parseNlu('добавь').kind).toBe('unknown');
  });
});

describe('parseNlu: мьют', () => {
  it('с минутами и без', () => {
    expect(parseNlu('замуть чат на 10 минут')).toEqual({ kind: 'mute', minutes: 10 });
    expect(parseNlu('замуть чат')).toEqual({ kind: 'mute', minutes: null });
    expect(parseNlu('закрой чат на 30')).toEqual({ kind: 'mute', minutes: 30 });
  });

  it('снятие', () => {
    expect(parseNlu('размуть чат')).toEqual({ kind: 'unmute' });
    expect(parseNlu('открой чат')).toEqual({ kind: 'unmute' });
    expect(parseNlu('выключи мут')).toEqual({ kind: 'unmute' });
  });
});

describe('parseNlu: прочее', () => {
  it('статистика', () => {
    expect(parseNlu('покажи статистику')).toEqual({ kind: 'stats' });
    expect(parseNlu('стата за сегодня')).toEqual({ kind: 'stats' });
  });

  it('помощь', () => {
    expect(parseNlu('что ты умеешь')).toEqual({ kind: 'help' });
  });

  it('непонятное — unknown, без исключений', () => {
    expect(parseNlu('расскажи анекдот').kind).toBe('unknown');
    expect(parseNlu('').kind).toBe('unknown');
    expect(parseNlu('???').kind).toBe('unknown');
  });
});
