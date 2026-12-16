/**
 * Порты (интерфейсы) между чистой логикой модерации и слоем Baileys.
 * Всё, что ниже, можно тестировать без WhatsApp — реализации подставляются фейками.
 * Адаптер над Baileys живёт в src/wa/ и реализует эти интерфейсы.
 */

export interface InboundMessage {
  chatJid: string;
  /** JID отправителя (в группах — participant). */
  senderJid: string;
  messageId: string;
  /** Сообщение отправлено самим ботом. */
  fromMe: boolean;
  /** Извлечённый текст (подпись к медиа тоже считается). Может быть пустым. */
  text: string;
  timestampMs: number;
  /**
   * Сырой ключ сообщения (WAMessageKey), если есть. В v7 ключ содержит
   * дополнительные поля (participantAlt, addressingMode, …), которые WhatsApp
   * может требовать при удалении чужого сообщения — адаптер передаёт их как есть.
   */
  rawKey?: unknown;
}

/** Действия бота в группе. Реализуется адаптером Baileys. */
export interface GroupGateway {
  /** Отправить текст. Возвращает id отправленного сообщения (если известен) — нужен для автоудаления. */
  sendText(chatJid: string, text: string, mentions?: string[]): Promise<string | null>;
  /** Удалить сообщение (для чужих сообщений нужны права админа у бота). rawKey — сырой ключ, если есть. */
  deleteMessage(chatJid: string, messageId: string, senderJid: string, fromMe: boolean, rawKey?: unknown): Promise<void>;
  /** Исключить участника из группы. */
  removeParticipant(chatJid: string, userJid: string): Promise<void>;
  /** Режим «только админы пишут» (announcement). */
  setAnnouncement(chatJid: string, announcement: boolean): Promise<void>;
}

/** Роли участников в конкретной группе (с кэшем метаданных в реализации). */
export interface ChatRoles {
  /** userJid — админ или суперадмин этой группы. */
  isGroupAdmin(chatJid: string, userJid: string): Promise<boolean>;
  /** Бот — админ этой группы. */
  isBotAdmin(chatJid: string): Promise<boolean>;
}

/** Кто такой бот: какие JID считать «своими». */
export interface BotIdentity {
  isSelf(jid: string | null | undefined): boolean;
}

/**
 * Резолвер LID ↔ телефонный JID (эпоха LID-адресации в Baileys v7).
 * Реализуется LidMappingsRepo (персистентно, SQLite).
 */
export interface LidResolver {
  /** Все известные алиасы jid: он сам + LID/PN-формы. */
  aliases(jid: string): string[];
  /** Записать пару lid↔pn (идемпотентно). */
  upsert(lid: string, pn: string): void;
}
