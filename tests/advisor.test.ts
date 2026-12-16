import { beforeEach, describe, expect, it } from 'vitest';
import { adviseForChat, adviseAll } from '../src/assistant/advisor.js';
import { createDb, createRepos, type Repos } from '../src/db/index.js';

const CHAT = '12345@g.us';
const USER = '79001112233@s.whatsapp.net';

let repos: Repos;

beforeEach(() => {
  repos = createRepos(createDb(':memory:'));
});

function logN(kind: string, user: string, n: number, createdAt?: number): void {
  for (let i = 0; i < n; i++) {
    repos.adminLog.add(CHAT, user, kind, 'x');
  }
  if (createdAt !== undefined) {
    // Переставляем время напрямую (тестовая подделка прошлого).
    (repos.adminLog as unknown as { db: import('better-sqlite3').Database }).db
      .prepare('UPDATE admin_log SET created_at = ? WHERE chat_jid = ?')
      .run(createdAt, CHAT);
  }
}

describe('adviseForChat', () => {
  it('анти-линк включён, а белый список пуст — совет о доменах', () => {
    repos.chats.setToggle(CHAT, 'antilink', true);
    const advice = adviseForChat(repos, CHAT);
    expect(advice.some((a) => a.text.includes('белый список пуст'))).toBe(true);
  });

  it('анти-линк включён и белый список задан — такого совета нет', () => {
    repos.chats.setToggle(CHAT, 'antilink', true);
    repos.whitelist.add(CHAT, 'github.com');
    const advice = adviseForChat(repos, CHAT);
    expect(advice.some((a) => a.text.includes('белый список пуст'))).toBe(false);
  });

  it('много спама — совет про анти-спам', () => {
    logN('spam', USER, 6);
    const advice = adviseForChat(repos, CHAT);
    expect(advice.some((a) => a.text.includes('анти-спама'))).toBe(true);
  });

  it('ночные нарушения — совет про ночной режим', () => {
    const night = new Date(2026, 11, 16, 3, 0).getTime() / 1000; // 03:00
    logN('link', USER, 4, Math.floor(night));
    const advice = adviseForChat(repos, CHAT, { now: () => new Date(2026, 11, 16, 12, 0) });
    expect(advice.some((a) => a.text.includes('ночью'))).toBe(true);
  });

  it('один участник даёт большинство срабатываний — точечный совет', () => {
    logN('link', USER, 4);
    logN('spam', '79000000001@s.whatsapp.net', 1);
    const advice = adviseForChat(repos, CHAT);
    expect(advice.some((a) => a.text.includes('@79001112233'))).toBe(true);
  });

  it('всё выключено и журнал пуст — совет включить минимум', () => {
    const advice = adviseForChat(repos, CHAT);
    expect(advice.some((a) => a.text.includes('Все фильтры выключены'))).toBe(true);
    expect(advice.some((a) => a.text.includes('Приветствия выключены'))).toBe(true);
  });

  it('настроенная группа без нарушений — без «критичных» советов', () => {
    repos.chats.setToggle(CHAT, 'antilink', true);
    repos.chats.setToggle(CHAT, 'antispam', true);
    repos.chats.setToggle(CHAT, 'welcome', true);
    repos.chats.setWelcomeText(CHAT, 'Добро пожаловать, {user}! Правила в закрепе.');
    repos.whitelist.add(CHAT, 'github.com');
    repos.badwords.add(CHAT, 'казино', false);
    const advice = adviseForChat(repos, CHAT);
    expect(advice.every((a) => a.priority >= 4)).toBe(true); // только необязательные
  });

  it('советы отсортированы по приоритету', () => {
    logN('spam', USER, 6);
    repos.chats.setToggle(CHAT, 'antilink', true);
    const advice = adviseForChat(repos, CHAT);
    for (let i = 1; i < advice.length; i++) {
      expect(advice[i]!.priority).toBeGreaterThanOrEqual(advice[i - 1]!.priority);
    }
  });
});

describe('adviseAll', () => {
  it('возвращает только группы с советами', () => {
    repos.chats.setToggle(CHAT, 'antilink', true); // у этой группы будет совет (пустой whitelist)
    const all = adviseAll(repos);
    expect(all).toHaveLength(1);
    expect(all[0]!.chatJid).toBe(CHAT);
    expect(all[0]!.advice.length).toBeGreaterThan(0);
  });

  it('без известных групп — пустой список', () => {
    expect(adviseAll(createRepos(createDb(':memory:')))).toEqual([]);
  });
});
