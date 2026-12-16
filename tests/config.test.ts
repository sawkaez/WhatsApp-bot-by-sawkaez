import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

describe('loadConfig', () => {
  it('значения по умолчанию', () => {
    const c = loadConfig({});
    expect(c.prefix).toBe('!');
    expect(c.maxWarns).toBe(3);
    expect(c.spamMaxMessages).toBe(5);
    expect(c.spamWindowSeconds).toBe(10);
    expect(c.linkWhitelist).toEqual([]);
    expect(c.logLevel).toBe('info');
  });

  it('переопределение через env', () => {
    const c = loadConfig({
      BOT_PREFIX: '/',
      MAX_WARNS: '5',
      SPAM_MAX_MESSAGES: '8',
      SPAM_WINDOW_SECONDS: '30',
      LOG_LEVEL: 'debug',
      DB_PATH: '/tmp/x.db',
    });
    expect(c.prefix).toBe('/');
    expect(c.maxWarns).toBe(5);
    expect(c.spamMaxMessages).toBe(8);
    expect(c.spamWindowSeconds).toBe(30);
    expect(c.logLevel).toBe('debug');
    expect(c.dbPath).toBe('/tmp/x.db');
  });

  it('невалидное число — понятная ошибка', () => {
    expect(() => loadConfig({ MAX_WARNS: 'три' })).toThrow(/MAX_WARNS/);
    expect(() => loadConfig({ SPAM_MAX_MESSAGES: '0' })).toThrow(/SPAM_MAX_MESSAGES/);
  });

  it('белый список парсится через запятую', () => {
    const c = loadConfig({ LINK_WHITELIST: ' github.com, WIKIPEDIA.ORG , ,t.me ' });
    expect(c.linkWhitelist).toEqual(['github.com', 'wikipedia.org', 't.me']);
  });

  it('булевы значения', () => {
    expect(loadConfig({ LOG_PRETTY: 'false' }).logPretty).toBe(false);
    expect(loadConfig({ LOG_PRETTY: '0' }).logPretty).toBe(false);
    expect(loadConfig({ LOG_PRETTY: 'yes' }).logPretty).toBe(true);
  });

  it('пустые строки = дефолт', () => {
    expect(loadConfig({ MAX_WARNS: '  ' }).maxWarns).toBe(3);
  });
});
