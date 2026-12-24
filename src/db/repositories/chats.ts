import type { DB } from '../connection.js';

export interface ChatSettings {
  antilink: boolean;
  antispam: boolean;
  welcomeEnabled: boolean;
  /** Мягкий режим: варны выдаются, но бот никого не исключает сам. */
  softMode: boolean;
  welcomeText: string;
}

export const DEFAULT_WELCOME_TEXT = 'Добро пожаловать в группу, {user}! 👋';

interface ChatRow {
  jid: string;
  antilink: number;
  antispam: number;
  welcome_enabled: number;
  soft_mode: number;
  welcome_text: string;
}

const DEFAULTS: ChatSettings = {
  antilink: false,
  antispam: false,
  welcomeEnabled: false,
  softMode: false,
  welcomeText: DEFAULT_WELCOME_TEXT,
};

/** Имена колонок захардкожены здесь — пользовательский ввод в SQL не попадает. */
const TOGGLE_COLUMNS = {
  antilink: 'antilink',
  antispam: 'antispam',
  welcome: 'welcome_enabled',
  soft: 'soft_mode',
} as const;

export type ToggleName = keyof typeof TOGGLE_COLUMNS;

export class ChatsRepo {
  constructor(private readonly db: DB) {}

  /** Настройки чата; для неизвестного чата — значения по умолчанию (всё выключено). */
  get(chatJid: string): ChatSettings {
    const row = this.db
      .prepare('SELECT * FROM chats WHERE jid = ?')
      .get(chatJid) as ChatRow | undefined;
    if (!row) return { ...DEFAULTS };
    return {
      antilink: row.antilink === 1,
      antispam: row.antispam === 1,
      welcomeEnabled: row.welcome_enabled === 1,
      softMode: row.soft_mode === 1,
      welcomeText: row.welcome_text,
    };
  }

  setToggle(chatJid: string, name: ToggleName, enabled: boolean): void {
    const col = TOGGLE_COLUMNS[name];
    this.db
      .prepare(
        `INSERT INTO chats (jid, ${col}) VALUES (?, ?)
         ON CONFLICT(jid) DO UPDATE SET ${col} = excluded.${col}, updated_at = unixepoch()`,
      )
      .run(chatJid, enabled ? 1 : 0);
  }

  setWelcomeText(chatJid: string, text: string): void {
    this.db
      .prepare(
        `INSERT INTO chats (jid, welcome_text) VALUES (?, ?)
         ON CONFLICT(jid) DO UPDATE SET welcome_text = excluded.welcome_text, updated_at = unixepoch()`,
      )
      .run(chatJid, text);
  }

  /** Сохранить название группы (для отображения в панели). */
  setSubject(chatJid: string, subject: string): void {
    this.db
      .prepare(
        `INSERT INTO chats (jid, subject) VALUES (?, ?)
         ON CONFLICT(jid) DO UPDATE SET subject = excluded.subject, updated_at = unixepoch()`,
      )
      .run(chatJid, subject);
  }

  /**
   * Все группы, о которых бот знает из любой таблицы
   * (настройки, варны, статистика, журнал, списки, мьюты).
   */
  listKnown(): { jid: string; subject: string | null }[] {
    return this.db
      .prepare(
        `SELECT u.jid AS jid, c.subject AS subject FROM (
           SELECT jid FROM chats
           UNION SELECT chat_jid FROM warns
           UNION SELECT chat_jid FROM stats
           UNION SELECT chat_jid FROM admin_log
           UNION SELECT chat_jid FROM badwords
           UNION SELECT chat_jid FROM whitelist
           UNION SELECT chat_jid FROM mutes
         ) u LEFT JOIN chats c ON c.jid = u.jid
         ORDER BY u.jid`,
      )
      .all() as { jid: string; subject: string | null }[];
  }
}
