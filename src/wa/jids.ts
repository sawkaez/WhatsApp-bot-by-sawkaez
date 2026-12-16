/**
 * Работа с JID'ами WhatsApp. Чистый модуль.
 *
 * Форматы: «79001234567@s.whatsapp.net» (номер), «123456789@lid» (LID),
 * «79001234567:12@s.whatsapp.net» (устройство), «12036304@g.us» (группа).
 */

export const PN_SERVER = 's.whatsapp.net';
export const LID_SERVER = 'lid';
export const GROUP_SERVER = 'g.us';

/** «79001234567:12@s.whatsapp.net» → «79001234567@s.whatsapp.net». */
export function stripDevice(jid: string): string {
  const at = jid.indexOf('@');
  if (at === -1) return jid;
  const user = jid.slice(0, at);
  const colon = user.indexOf(':');
  return colon === -1 ? jid : `${user.slice(0, colon)}${jid.slice(at)}`;
}

/** Цифровая часть идентификатора (без устройства и домена). */
export function jidDigits(jid: string): string {
  return stripDevice(jid).split('@')[0] ?? '';
}

export function isGroupJid(jid: string): boolean {
  return jid.endsWith(`@${GROUP_SERVER}`);
}

export function isLidJid(jid: string): boolean {
  return jid.endsWith(`@${LID_SERVER}`);
}

export function isPnJid(jid: string): boolean {
  return jid.endsWith(`@${PN_SERVER}`);
}

/**
 * Совпадают ли два JID как один и тот же пользователь: тот же user И тот же
 * сервер, с учётом варианта с номером устройства. Цифры у LID и PN — разные
 * пространства: '123@lid' и '123@s.whatsapp.net' — РАЗНЫЕ люди, здесь они
 * НЕ матчатся (склейка идёт через lidMappings / поля phoneNumber у участников).
 */
export function jidMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  return stripDevice(a) === stripDevice(b);
}
