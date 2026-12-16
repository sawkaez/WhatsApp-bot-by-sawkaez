import type { Repos } from '../db/index.js';
import { DEFAULT_WELCOME_TEXT } from '../db/repositories/chats.js';

/**
 * Аналитический советник админа. Полностью локальный: читает журнал модерации
 * и настройки группы, формирует конкретные рекомендации. Чистый по выводу
 * (возвращает строки), побочные чтения — через Repos.
 */

export interface Advice {
  /** Приоритет: чем меньше, тем важнее. */
  priority: number;
  text: string;
}

export interface AdvisorOptions {
  /** За сколько последних часов анализировать журнал. */
  windowHours?: number;
  now?: () => Date;
}

const NIGHT_START = 0; // 00:00
const NIGHT_END = 7;   // 07:00

/** Советы по конкретной группе. */
export function adviseForChat(repos: Repos, chatJid: string, opts: AdvisorOptions = {}): Advice[] {
  const windowHours = opts.windowHours ?? 24 * 7; // неделя по умолчанию
  const now = opts.now ? opts.now() : new Date();
  const out: Advice[] = [];

  const settings = repos.chats.get(chatJid);
  const whitelist = repos.whitelist.list(chatJid);
  const badwords = repos.badwords.list(chatJid);

  // --- Настройки ---
  if (settings.antilink && whitelist.length === 0) {
    out.push({
      priority: 1,
      text: 'Анти-ссылки включены, но белый список пуст — удаляются ВСЕ ссылки. Добавьте доверенные домены (!allow), иначе полезные ссылки тоже пропадают.',
    });
  }
  if (!settings.welcomeEnabled) {
    out.push({
      priority: 4,
      text: 'Приветствия выключены. Включите (!welcome on), чтобы новички сразу видели правила и чувствовали заботу.',
    });
  }
  if (settings.welcomeEnabled && settings.welcomeText === DEFAULT_WELCOME_TEXT) {
    out.push({
      priority: 5,
      text: 'Приветствие стандартное. Персонализируйте его (!setwelcome) — добавьте ссылку на правила или закреплённый пост.',
    });
  }
  if (badwords.length === 0) {
    out.push({
      priority: 5,
      text: 'Стоп-список пуст. Если в группе бывают оскорбления, добавьте базовые стоп-слова (!addword).',
    });
  }

  // --- Журнал модерации за окно ---
  const sinceSec = Math.floor(now.getTime() / 1000) - windowHours * 3600;
  const rows = repos.adminLog.latest(500).filter((r) => r.chatJid === chatJid && r.createdAt >= sinceSec);
  const byKind = new Map<string, number>();
  const byUser = new Map<string, number>();
  let nightSpam = 0;
  for (const r of rows) {
    byKind.set(r.kind, (byKind.get(r.kind) ?? 0) + 1);
    if (r.userJid) byUser.set(r.userJid, (byUser.get(r.userJid) ?? 0) + 1);
    const hour = new Date(r.createdAt * 1000).getHours();
    if (hour >= NIGHT_START && hour < NIGHT_END) nightSpam++;
  }

  const spamCount = byKind.get('spam') ?? 0;
  const linkCount = byKind.get('link') ?? 0;

  if (spamCount >= 5) {
    out.push({
      priority: 0,
      text: `За неделю ${spamCount} срабатываний анти-спама. Если он ещё выключен — включите (!antispam on); если включен, рассмотрите ужесточение порога в .env (SPAM_MAX_MESSAGES).`,
    });
  }
  if (nightSpam >= 3) {
    out.push({
      priority: 1,
      text: `Заметная доля нарушений — ночью (${nightSpam} между 00:00 и 07:00). Подумайте о ночном мьюте (!mute) в часы пик или о ночном дежурстве админов.`,
    });
  }
  if (linkCount >= 5) {
    out.push({
      priority: 1,
      text: `${linkCount} удалённых ссылок за неделю. Убедитесь, что белый список актуален (!allowlist) — возможно, легитимные домены удаляются зря.`,
    });
  }

  // Один пользователь — источник большинства нарушений
  if (rows.length >= 5) {
    let topUser: string | null = null;
    let topCount = 0;
    for (const [u, c] of byUser) {
      if (c > topCount) {
        topCount = c;
        topUser = u;
      }
    }
    if (topUser && topCount / rows.length >= 0.5 && topCount >= 3) {
      const short = topUser.split('@')[0];
      out.push({
        priority: 0,
        text: `${topCount} из ${rows.length} срабатываний — от одного участника (@${short}). Рассмотрите !warn или !ban вместо бесконечных удалений.`,
      });
    }
  }

  // Нет активности модерации — возможно, всё выключено
  const nothingOn = !settings.antilink && !settings.antispam && badwords.length === 0;
  if (nothingOn) {
    out.push({
      priority: 2,
      text: 'Все фильтры выключены. Минимальный набор: !antispam on и несколько стоп-слов.',
    });
  }

  return out.sort((a, b) => a.priority - b.priority);
}

/** Советы по всем известным группам (для панели). */
export function adviseAll(repos: Repos, opts: AdvisorOptions = {}): { chatJid: string; advice: Advice[] }[] {
  return repos.chats
    .listKnown()
    .map((c) => ({ chatJid: c.jid, advice: adviseForChat(repos, c.jid, opts) }))
    .filter((g) => g.advice.length > 0);
}
