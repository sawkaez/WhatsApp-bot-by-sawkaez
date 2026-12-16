import { describe, expect, it } from 'vitest';
import { analyzeLinks, extractHost, isHostAllowed, normalizeDomain } from '../src/filters/linkFilter.js';

describe('extractHost', () => {
  it('режет схему, путь, query и fragment', () => {
    expect(extractHost('https://example.com/path?q=1#frag')).toBe('example.com');
  });
  it('выкидывает userinfo и порт', () => {
    expect(extractHost('https://user:pw@Example.COM:8080/x')).toBe('example.com');
  });
  it('работает без схемы', () => {
    expect(extractHost('www.T.me/channel')).toBe('www.t.me');
  });
  it('убирает финальную точку', () => {
    expect(extractHost('example.com.')).toBe('example.com');
  });
  it('возвращает null для пустого хоста', () => {
    expect(extractHost('https://')).toBeNull();
  });
});

describe('normalizeDomain', () => {
  it('lowercase, без www и финальной точки', () => {
    expect(normalizeDomain('WWW.Example.COM.')).toBe('example.com');
    expect(normalizeDomain('www.www.example.com')).toBe('example.com');
  });
});

describe('isHostAllowed', () => {
  const wl = new Set(['example.com']);
  it('разрешает точное совпадение', () => {
    expect(isHostAllowed('example.com', wl)).toBe(true);
  });
  it('разрешает поддомены разрешённого домена', () => {
    expect(isHostAllowed('cdn.assets.example.com', wl)).toBe(true);
  });
  it('НЕ разрешает похожие домены (суффикс-атака)', () => {
    expect(isHostAllowed('example.com.evil.com', wl)).toBe(false);
    expect(isHostAllowed('notexample.com', wl)).toBe(false);
  });
  it('регистр и www не влияют', () => {
    expect(isHostAllowed('WWW.Example.COM', wl)).toBe(true);
  });
  it('пустой хост считается разрешённым', () => {
    expect(isHostAllowed('', new Set())).toBe(true);
  });
});

describe('analyzeLinks', () => {
  const empty = new Set<string>();

  it('находит явные http(s) ссылки', () => {
    const r = analyzeLinks('заходи на https://t.me/scamchannel пожалуйста', empty);
    expect(r.hasLinks).toBe(true);
    expect(r.violatingHosts).toEqual(['t.me']);
  });

  it('находит www-ссылки без схемы', () => {
    const r = analyzeLinks('www.free-money.top ждёт', empty);
    expect(r.violatingHosts).toEqual(['free-money.top']);
  });

  it('находит «голые» домены с известным TLD', () => {
    expect(analyzeLinks('скидки на promo-sale.click', empty).violatingHosts).toEqual(['promo-sale.click']);
    expect(analyzeLinks('чат в телеге t.me/durov', empty).violatingHosts).toEqual(['t.me']);
  });

  it('игнорирует домены с неизвестным TLD (file.txt, app.py)', () => {
    const r = analyzeLinks('смотри file.txt и app.py, не путай', empty);
    expect(r.hasLinks).toBe(false);
  });

  it('не ловит файлы с расширениями, совпадающими с ccTLD (deploy.sh, script.pl, README.md)', () => {
    expect(analyzeLinks('запусти deploy.sh', empty).hasLinks).toBe(false);
    expect(analyzeLinks('поправь script.pl', empty).hasLinks).toBe(false);
    expect(analyzeLinks('читай README.md', empty).hasLinks).toBe(false);
  });

  it('не ловит e-mail как голой домен', () => {
    const r = analyzeLinks('пиши на user@gmail.com', empty);
    expect(r.hasLinks).toBe(false);
  });

  it('не ловит версии и числа (1.2.3, v2.0.1)', () => {
    expect(analyzeLinks('обновились до 1.2.3 и v2.0.1', empty).hasLinks).toBe(false);
  });

  it('не ловит расширения файлов с цифровым «TLD»', () => {
    expect(analyzeLinks('архив backup.2024', empty).hasLinks).toBe(false);
  });

  it('ловит кириллические домены', () => {
    expect(analyzeLinks('заходи на сайт.рф', empty).violatingHosts).toEqual(['сайт.рф']);
  });

  it('порт и путь не мешают определить хост', () => {
    const r = analyzeLinks('http://evil.example.net:8080/phish?x=1', empty);
    expect(r.violatingHosts).toEqual(['evil.example.net']);
  });

  it('белый список: разрешённый домен не нарушает', () => {
    const r = analyzeLinks('репо тут https://github.com/user/repo', new Set(['github.com']));
    expect(r.hasLinks).toBe(true);
    expect(r.violatingHosts).toEqual([]);
  });

  it('белый список: поддомен разрешённого домена тоже ок', () => {
    const r = analyzeLinks('см. gist.github.com/abc', new Set(['github.com']));
    expect(r.violatingHosts).toEqual([]);
  });

  it('смешанный текст: нарушает только неразрешённый домен', () => {
    const r = analyzeLinks('github.com/ok и потом scam-click.top', new Set(['github.com']));
    expect(r.violatingHosts).toEqual(['scam-click.top']);
  });

  it('дедуплицирует повторные ссылки на один хост', () => {
    const r = analyzeLinks('spam.top spam.top https://spam.top/x', empty);
    expect(r.hosts).toEqual(['spam.top']);
  });

  it('пустой текст — без срабатываний', () => {
    expect(analyzeLinks('', empty).hasLinks).toBe(false);
  });

  it('текст без ссылок — без срабатываний', () => {
    expect(analyzeLinks('обычное сообщение без всяких ссылок', empty).hasLinks).toBe(false);
  });
});
