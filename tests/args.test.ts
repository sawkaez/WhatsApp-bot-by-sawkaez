import { describe, expect, it } from 'vitest';
import { digitsToJid, extractReason, parseCommand, resolveTargets } from '../src/commands/args.js';

describe('parseCommand', () => {
  it('разбирает имя и аргументы', () => {
    expect(parseCommand('!warn @user спам', '!')).toEqual({
      name: 'warn',
      args: ['@user', 'спам'],
      raw: '@user спам',
    });
  });

  it('имя приводится к lowercase', () => {
    expect(parseCommand('!WaRn @x', '!')!.name).toBe('warn');
  });

  it('команда без аргументов', () => {
    expect(parseCommand('!help', '!')).toEqual({ name: 'help', args: [], raw: '' });
  });

  it('raw сохраняет многострочность', () => {
    expect(parseCommand('!setwelcome Привет\n{user}!', '!')!.raw).toBe('Привет\n{user}!');
  });

  it('не команда — null', () => {
    expect(parseCommand('просто текст', '!')).toBeNull();
    expect(parseCommand('', '!')).toBeNull();
    expect(parseCommand('!', '!')).toBeNull();
  });

  it('другой префикс — null', () => {
    expect(parseCommand('/help', '!')).toBeNull();
  });
});

describe('digitsToJid', () => {
  it('достаёт цифры из форматированного номера', () => {
    expect(digitsToJid('@7 (999) 123-45-67')).toBe('79991234567@s.whatsapp.net');
    expect(digitsToJid('+79991234567')).toBe('79991234567@s.whatsapp.net');
  });

  it('слишком короткие/длинные номера отклоняет', () => {
    expect(digitsToJid('1234')).toBeNull();
    expect(digitsToJid('1'.repeat(16))).toBeNull();
  });
});

describe('resolveTargets', () => {
  const M = ['111@s.whatsapp.net', '222@s.whatsapp.net'];

  it('приоритет — явные упоминания', () => {
    expect(resolveTargets([], M, '333@s.whatsapp.net')).toEqual(M);
  });

  it('упоминания дедуплицируются', () => {
    expect(resolveTargets([], ['111@s.whatsapp.net', '111@s.whatsapp.net'], null)).toEqual([
      '111@s.whatsapp.net',
    ]);
  });

  it('без упоминаний — автор цитаты', () => {
    expect(resolveTargets([], [], '333@s.whatsapp.net')).toEqual(['333@s.whatsapp.net']);
  });

  it('без упоминаний и цитаты — номера из аргументов', () => {
    expect(resolveTargets(['79991234567'], [], null)).toEqual(['79991234567@s.whatsapp.net']);
  });

  it('мусорные аргументы пропускаются', () => {
    expect(resolveTargets(['привет'], [], null)).toEqual([]);
  });

  it('совсем без целей — пустой массив', () => {
    expect(resolveTargets([], [], null)).toEqual([]);
  });
});

describe('extractReason', () => {
  it('выкидывает токены-упоминания', () => {
    expect(extractReason('@79991234567 спам и реклама')).toBe('спам и реклама');
  });

  it('выкидывает голые номера телефонов (цель без @)', () => {
    expect(extractReason('79991234567 спам')).toBe('спам');
    expect(extractReason('+7 999 123-45-67 реклама')).toBe('реклама');
  });

  it('не режет короткие числа — это может быть часть причины', () => {
    expect(extractReason('@79991234567 опоздал на 15 минут')).toBe('опоздал на 15 минут');
  });

  it('только упоминания — пустая причина', () => {
    expect(extractReason('@79001112233 @79004445566')).toBe('');
  });
});
