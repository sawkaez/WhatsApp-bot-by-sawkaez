import { beforeEach, describe, expect, it } from 'vitest';
import { createDb, createRepos, type Repos, type DB } from '../src/db/index.js';

const CHAT = '12345@g.us';
const USER = '79001112233@s.whatsapp.net';
const ADMIN = '79009998877@s.whatsapp.net';

let db: DB;
let repos: Repos;

beforeEach(() => {
  db = createDb(':memory:');
  repos = createRepos(db);
});

describe('ChatsRepo', () => {
  it('неизвестный чат — всё выключено', () => {
    const s = repos.chats.get(CHAT);
    expect(s).toMatchObject({ antilink: false, antispam: false, welcomeEnabled: false });
    expect(s.welcomeText).toContain('{user}');
  });

  it('переключатели включаются и выключаются', () => {
    repos.chats.setToggle(CHAT, 'antilink', true);
    expect(repos.chats.get(CHAT).antilink).toBe(true);
    repos.chats.setToggle(CHAT, 'antilink', false);
    expect(repos.chats.get(CHAT).antilink).toBe(false);
  });

  it('переключатели независимы друг от друга', () => {
    repos.chats.setToggle(CHAT, 'antilink', true);
    repos.chats.setToggle(CHAT, 'antispam', true);
    repos.chats.setToggle(CHAT, 'welcome', true);
    const s = repos.chats.get(CHAT);
    expect(s.antilink && s.antispam && s.welcomeEnabled).toBe(true);
    repos.chats.setToggle(CHAT, 'antispam', false);
    const s2 = repos.chats.get(CHAT);
    expect(s2.antilink).toBe(true);
    expect(s2.antispam).toBe(false);
  });

  it('шаблон приветствия сохраняется', () => {
    repos.chats.setWelcomeText(CHAT, 'Йо, {user}!');
    expect(repos.chats.get(CHAT).welcomeText).toBe('Йо, {user}!');
  });

  it('настройки разных чатов изолированы', () => {
    repos.chats.setToggle(CHAT, 'antilink', true);
    expect(repos.chats.get('other@g.us').antilink).toBe(false);
  });
});

describe('WarnsRepo', () => {
  it('add инкрементирует счётчик', () => {
    expect(repos.warns.add(CHAT, USER, ADMIN, 'первый')).toBe(1);
    expect(repos.warns.add(CHAT, USER, null, 'авто')).toBe(2);
    expect(repos.warns.get(CHAT, USER)).toBe(2);
  });

  it('remove уменьшает, но не ниже нуля', () => {
    repos.warns.add(CHAT, USER, ADMIN, 'x');
    expect(repos.warns.remove(CHAT, USER)).toBe(0);
    expect(repos.warns.remove(CHAT, USER)).toBe(0);
    expect(repos.warns.remove(CHAT, USER)).toBe(0);
  });

  it('reset обнуляет счётчик', () => {
    repos.warns.add(CHAT, USER, ADMIN, 'x');
    repos.warns.add(CHAT, USER, ADMIN, 'y');
    repos.warns.reset(CHAT, USER);
    expect(repos.warns.get(CHAT, USER)).toBe(0);
  });

  it('журнал хранит причины и автора (null = авто)', () => {
    repos.warns.add(CHAT, USER, ADMIN, 'ручной');
    repos.warns.add(CHAT, USER, null, 'авто-ссылка');
    const h = repos.warns.history(CHAT, USER);
    expect(h).toHaveLength(2);
    expect(h[0]!.reason).toBe('авто-ссылка'); // свежие первыми
    expect(h[0]!.adminJid).toBeNull();
    expect(h[1]!.adminJid).toBe(ADMIN);
  });

  it('после reset журнал сохраняется', () => {
    repos.warns.add(CHAT, USER, ADMIN, 'было');
    repos.warns.reset(CHAT, USER);
    expect(repos.warns.history(CHAT, USER)).toHaveLength(1);
  });

  it('пользователи разных чатов изолированы', () => {
    repos.warns.add(CHAT, USER, ADMIN, 'x');
    expect(repos.warns.get('other@g.us', USER)).toBe(0);
  });
});

describe('WhitelistRepo', () => {
  it('add/list/remove, домены в lowercase', () => {
    expect(repos.whitelist.add(CHAT, 'GitHub.COM')).toBe(true);
    expect(repos.whitelist.list(CHAT)).toEqual(['github.com']);
    expect(repos.whitelist.remove(CHAT, 'github.com')).toBe(true);
    expect(repos.whitelist.list(CHAT)).toEqual([]);
  });

  it('повторный add — false, remove несуществующего — false', () => {
    repos.whitelist.add(CHAT, 'a.com');
    expect(repos.whitelist.add(CHAT, 'a.com')).toBe(false);
    expect(repos.whitelist.remove(CHAT, 'b.com')).toBe(false);
  });

  it('нормализация при записи: www., регистр и финальная точка не дают дублей', () => {
    expect(repos.whitelist.add(CHAT, 'WWW.GitHub.COM.')).toBe(true);
    expect(repos.whitelist.list(CHAT)).toEqual(['github.com']);
    expect(repos.whitelist.add(CHAT, 'github.com')).toBe(false); // не дубль
    expect(repos.whitelist.remove(CHAT, 'www.github.com')).toBe(true);
    expect(repos.whitelist.list(CHAT)).toEqual([]);
  });
});

describe('BadwordsRepo', () => {
  it('add/list/remove с флагом regex', () => {
    repos.badwords.add(CHAT, 'дурак', false);
    repos.badwords.add(CHAT, '\\d{16}', true);
    const list = repos.badwords.list(CHAT);
    expect(list).toContainEqual({ pattern: 'дурак', isRegex: false });
    expect(list).toContainEqual({ pattern: '\\d{16}', isRegex: true });
    expect(repos.badwords.remove(CHAT, 'дурак')).toBe(true);
    expect(repos.badwords.remove(CHAT, 'дурак')).toBe(false);
  });
});

describe('StatsRepo', () => {
  it('считает сообщения по дням', () => {
    repos.stats.trackMessage(CHAT, USER, '2026-12-15');
    repos.stats.trackMessage(CHAT, USER, '2026-12-15');
    repos.stats.trackMessage(CHAT, USER, '2026-12-16');
    expect(repos.stats.getUserTotals(CHAT, USER)).toEqual({ messages: 3, deleted: 0 });
  });

  it('считает удалённые отдельно', () => {
    repos.stats.trackMessage(CHAT, USER, '2026-12-16');
    repos.stats.trackDeleted(CHAT, USER, '2026-12-16');
    expect(repos.stats.getUserTotals(CHAT, USER)).toEqual({ messages: 1, deleted: 1 });
  });

  it('top за конкретный день с сортировкой', () => {
    const u2 = '79000000002@s.whatsapp.net';
    repos.stats.trackMessage(CHAT, USER, '2026-12-16');
    repos.stats.trackMessage(CHAT, u2, '2026-12-16');
    repos.stats.trackMessage(CHAT, u2, '2026-12-16');
    repos.stats.trackMessage(CHAT, USER, '2026-12-15'); // вчера — не входит
    const top = repos.stats.top(CHAT, '2026-12-16');
    expect(top.map((t) => t.userJid)).toEqual([u2, USER]);
    expect(top[0]!.messages).toBe(2);
  });
});

describe('MutesRepo', () => {
  it('set/get/clear', () => {
    expect(repos.mutes.get(CHAT)).toBeNull();
    repos.mutes.set(CHAT, 1_000_000);
    expect(repos.mutes.get(CHAT)).toBe(1_000_000);
    repos.mutes.clear(CHAT);
    expect(repos.mutes.get(CHAT)).toBeNull();
  });

  it('повторный set перезаписывает срок', () => {
    repos.mutes.set(CHAT, 100);
    repos.mutes.set(CHAT, 200);
    expect(repos.mutes.get(CHAT)).toBe(200);
  });

  it('listExpired: до истечения не отдаёт, после — отдаёт', () => {
    repos.mutes.set(CHAT, 1_000);
    expect(repos.mutes.listExpired(999)).toEqual([]);
    expect(repos.mutes.listExpired(1_000)).toEqual([{ chatJid: CHAT, until: 1_000 }]);
  });
});
