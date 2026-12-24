export const DEFAULT_WELCOME_TEXT = 'Добро пожаловать в группу, {user}! 👋';
const DEFAULTS = {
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
};
export class ChatsRepo {
    db;
    constructor(db) {
        this.db = db;
    }
    /** Настройки чата; для неизвестного чата — значения по умолчанию (всё выключено). */
    get(chatJid) {
        const row = this.db
            .prepare('SELECT * FROM chats WHERE jid = ?')
            .get(chatJid);
        if (!row)
            return { ...DEFAULTS };
        return {
            antilink: row.antilink === 1,
            antispam: row.antispam === 1,
            welcomeEnabled: row.welcome_enabled === 1,
            softMode: row.soft_mode === 1,
            welcomeText: row.welcome_text,
        };
    }
    setToggle(chatJid, name, enabled) {
        const col = TOGGLE_COLUMNS[name];
        this.db
            .prepare(`INSERT INTO chats (jid, ${col}) VALUES (?, ?)
         ON CONFLICT(jid) DO UPDATE SET ${col} = excluded.${col}, updated_at = unixepoch()`)
            .run(chatJid, enabled ? 1 : 0);
    }
    setWelcomeText(chatJid, text) {
        this.db
            .prepare(`INSERT INTO chats (jid, welcome_text) VALUES (?, ?)
         ON CONFLICT(jid) DO UPDATE SET welcome_text = excluded.welcome_text, updated_at = unixepoch()`)
            .run(chatJid, text);
    }
    /** Сохранить название группы (для отображения в панели). */
    setSubject(chatJid, subject) {
        this.db
            .prepare(`INSERT INTO chats (jid, subject) VALUES (?, ?)
         ON CONFLICT(jid) DO UPDATE SET subject = excluded.subject, updated_at = unixepoch()`)
            .run(chatJid, subject);
    }
    /**
     * Все группы, о которых бот знает из любой таблицы
     * (настройки, варны, статистика, журнал, списки, мьюты).
     */
    listKnown() {
        return this.db
            .prepare(`SELECT u.jid AS jid, c.subject AS subject FROM (
           SELECT jid FROM chats
           UNION SELECT chat_jid FROM warns
           UNION SELECT chat_jid FROM stats
           UNION SELECT chat_jid FROM admin_log
           UNION SELECT chat_jid FROM badwords
           UNION SELECT chat_jid FROM whitelist
           UNION SELECT chat_jid FROM mutes
         ) u LEFT JOIN chats c ON c.jid = u.jid
         ORDER BY u.jid`)
            .all();
    }
}
//# sourceMappingURL=chats.js.map