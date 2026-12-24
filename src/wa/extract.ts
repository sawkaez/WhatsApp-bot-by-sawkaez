/**
 * Извлечение данных из сырого сообщения WhatsApp. Осознанно работает через
 * unknown + сужение, чтобы не тянуть типы Baileys в команды и тесты.
 * Адаптер (src/wa/) передаёт сюда настоящий WAMessage.
 */

export type Raw = unknown;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/** Обёртки, которые нужно развернуть, чтобы добраться до реального контента. */
const WRAPPER_KEYS = [
  'ephemeralMessage',
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'documentWithCaptionMessage',
  'groupMentionedMessage',
  'editedMessage',
  'associatedChildMessage',
  'groupStatusMessage',
  'groupStatusMessageV2',
  'pollCreationMessageV4', // в отличие от остальных версий — обёртка, а не сам опрос
] as const;

export function unwrapMessage(raw: Raw): Record<string, unknown> | null {
  if (!isRecord(raw)) return null;
  let msg: unknown = (raw as { message?: unknown }).message;
  if (!isRecord(msg)) return null;
  for (let guard = 0; guard < 10; guard++) {
    const wrapper = WRAPPER_KEYS.find((k) => isRecord((msg as Record<string, unknown>)[k]));
    if (wrapper) {
      const inner = (msg as Record<string, unknown>)[wrapper];
      const next = isRecord(inner) ? inner.message : undefined;
      if (!isRecord(next)) break;
      msg = next;
      continue;
    }
    // Отредактированные сообщения: protocolMessage { type: MESSAGE_EDIT, editedMessage }
    const proto = (msg as Record<string, unknown>).protocolMessage;
    if (isRecord(proto) && isRecord(proto.editedMessage)) {
      msg = proto.editedMessage;
      continue;
    }
    break;
  }
  return isRecord(msg) ? msg : null;
}

/** Служебная правка сообщения (protocolMessage с editedMessage), а не новое сообщение. */
export function isEditEnvelope(raw: Raw): boolean {
  let msg: unknown = isRecord(raw) ? raw.message : null;
  for (let guard = 0; guard < 10 && isRecord(msg); guard++) {
    if (isRecord(msg.protocolMessage)) return isRecord(msg.protocolMessage.editedMessage);
    const record = msg;
    const wrapper = WRAPPER_KEYS.find((k) => isRecord(record[k]));
    if (!wrapper) return false;
    msg = (record[wrapper] as Record<string, unknown>).message;
  }
  return false;
}

/** Текст сообщения: conversation / extendedText / подписи к медиа. */
export function extractText(raw: Raw): string {
  const msg = unwrapMessage(raw);
  if (!msg) return '';
  if (typeof msg.conversation === 'string') return msg.conversation;
  const ext = msg.extendedTextMessage;
  if (isRecord(ext) && typeof ext.text === 'string') return ext.text;
  for (const key of ['imageMessage', 'videoMessage', 'documentMessage']) {
    const media = msg[key];
    if (isRecord(media) && typeof media.caption === 'string') return media.caption;
  }
  return '';
}

/** Вопрос и варианты опроса, по строке на каждый. Пустая строка — это не опрос. */
export function extractPollText(raw: Raw): string {
  const msg = unwrapMessage(raw);
  const key = msg && Object.keys(msg).find((k) => /^pollCreationMessage(?:V\d+)?$/.test(k) && isRecord(msg[k]));
  if (!msg || !key) return '';
  const poll = msg[key] as Record<string, unknown>;
  const options = Array.isArray(poll.options) ? poll.options : [];
  return [poll.name, ...options.map((o) => (isRecord(o) ? o.optionName : null))]
    .filter((s): s is string => typeof s === 'string' && s !== '')
    .join('\n');
}

/** Поля, у которых бывает contextInfo (упоминания, цитаты). */
const CONTEXT_HOSTS = [
  'extendedTextMessage',
  'imageMessage',
  'videoMessage',
  'documentMessage',
  'audioMessage',
  'stickerMessage',
  'locationMessage',
  'contactMessage',
  'contactsArrayMessage',
  'pollCreationMessage',
  'pollCreationMessageV2',
  'pollCreationMessageV3',
  'buttonsMessage',
  'listMessage',
  'templateMessage',
  'interactiveMessage',
  'productMessage',
  'orderMessage',
  'invoiceMessage',
  'eventMessage',
] as const;

function findContextInfo(msg: Record<string, unknown>): Record<string, unknown> | null {
  if (isRecord(msg.contextInfo)) return msg.contextInfo;
  for (const key of CONTEXT_HOSTS) {
    const host = msg[key];
    if (isRecord(host) && isRecord(host.contextInfo)) return host.contextInfo;
  }
  return null;
}

/** JID'ы упомянутых пользователей (в тексте видны как «@7900…»). */
export function getMentions(raw: Raw): string[] {
  const msg = unwrapMessage(raw);
  if (!msg) return [];
  const ctx = findContextInfo(msg);
  const list = ctx?.mentionedJid;
  if (!Array.isArray(list)) return [];
  return list.filter((j): j is string => typeof j === 'string' && j.length > 0);
}

/** Автор процитированного сообщения (в группах — contextInfo.participant). */
export function getQuotedParticipant(raw: Raw): string | null {
  const msg = unwrapMessage(raw);
  if (!msg) return null;
  const ctx = findContextInfo(msg);
  const p = ctx?.participant;
  return typeof p === 'string' && p.length > 0 ? p : null;
}

/** Служебные сообщения: в чате их не видно, удалять нечего. */
const SERVICE_KEYS = new Set([
  'protocolMessage', 'senderKeyDistributionMessage', 'messageContextInfo', 'reactionMessage', 'encReactionMessage',
  'pinInChatMessage', 'keepInChatMessage', 'pollUpdateMessage', 'encCommentMessage', 'secretEncryptedMessage',
]);

/** Видимое сообщение чата, а не реакция, голос в опросе, закрепление и т. п. */
export function isChatContent(raw: Raw): boolean {
  const msg = isRecord(raw) ? raw.message : null;
  return isRecord(msg) && Object.keys(msg).some((k) => msg[k] != null && !SERVICE_KEYS.has(k)) && !isEditEnvelope(raw);
}

/** id сообщения, которое отправитель или админ удалил у всех; null — это не удаление. */
export function revokedMessageId(raw: Raw): string | null {
  const msg = isRecord(raw) ? raw.message : null;
  const protocol = isRecord(msg) ? msg.protocolMessage : null;
  if (!isRecord(protocol) || protocol.type !== 0 || !isRecord(protocol.key)) return null; // 0 = REVOKE
  return typeof protocol.key.id === 'string' ? protocol.key.id : null;
}
