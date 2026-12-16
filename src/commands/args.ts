/**
 * Разбор команд и аргументов. Чистый модуль.
 *
 * WhatsApp в тексте сообщения подставляет упоминания как «@79001234567»,
 * а сами JID лежат в contextInfo.mentionedJid — поэтому цели команды
 * вычисляются из mentions/quoted, а не из текста.
 */

export interface ParsedCommand {
  /** Имя команды в lowercase, без префикса. */
  name: string;
  /** Аргументы, разбитые по пробелам. */
  args: string[];
  /** Весь «хвост» после имени команды, как есть (для причин варна, текста приветствия). */
  raw: string;
}

export function parseCommand(text: string, prefix: string): ParsedCommand | null {
  if (!prefix || !text.startsWith(prefix)) return null;
  const body = text.slice(prefix.length).trimStart();
  if (body === '') return null;
  const m = /^(\S+)(?:\s+([\s\S]*))?$/.exec(body);
  if (!m) return null;
  const name = m[1]!.toLowerCase();
  const raw = (m[2] ?? '').trim();
  const args = raw === '' ? [] : raw.split(/\s+/);
  return { name, args, raw };
}

/**
 * «@7 (999) 123-45-67» → «79991234567@s.whatsapp.net».
 * Возвращает null, если цифр слишком мало/много для телефонного номера.
 */
export function digitsToJid(token: string): string | null {
  const digits = token.replace(/^@/, '').replace(/\D/g, '');
  if (digits.length < 5 || digits.length > 15) return null;
  return `${digits}@s.whatsapp.net`;
}

/**
 * Целевые пользователи команды, по приоритету:
 *  1. явные упоминания (@user),
 *  2. автор процитированного сообщения,
 *  3. номера телефонов из аргументов.
 * Дубликаты убираются.
 */
export function resolveTargets(
  args: string[],
  mentioned: readonly string[],
  quotedParticipant?: string | null,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (jid: string | null | undefined): void => {
    if (jid && !seen.has(jid)) {
      seen.add(jid);
      out.push(jid);
    }
  };

  for (const jid of mentioned) push(jid);
  if (out.length === 0) push(quotedParticipant);
  if (out.length === 0) {
    for (const a of args) push(digitsToJid(a));
  }
  return out;
}

/**
 * Причина из хвоста команды: выкидываем токены-упоминания («@7900…») и
 * номера телефонов-целей. Номер может быть одним токеном («79991234567»)
 * или разбит пробелами («+7 999 123-45-67») — ведущую цепочку телефонных
 * токенов с 5–15 цифрами суммарно снимаем целиком. Короткие числа в тексте
 * причины («опоздал на 15 минут») сохраняются.
 */
export function extractReason(raw: string): string {
  const tokens = raw
    .split(/\s+/)
    .filter(Boolean)
    .filter((t) => !t.startsWith('@'));

  // Ведущий номер телефона (возможно, из нескольких токенов).
  let i = 0;
  let digits = 0;
  while (i < tokens.length) {
    const t = tokens[i]!;
    const d = t.replace(/\D/g, '').length;
    if (d === 0 || !/^[0-9()+\-]+$/.test(t) || digits + d > 15) break;
    digits += d;
    i++;
  }
  const rest = digits >= 5 ? tokens.slice(i) : tokens;

  // Одиночные токены-номера (>= 5 цифр) выкидываем где угодно.
  return rest
    .filter((t) => t.replace(/\D/g, '').length < 5)
    .join(' ')
    .trim();
}
