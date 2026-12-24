/**
 * Схема БД. unixepoch() доступен с SQLite 3.38 — better-sqlite3
 * поставляется с заметно более новой версией, так что это безопасно.
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS chats (
  jid             TEXT PRIMARY KEY,
  subject         TEXT,           -- название группы (для панели), обновляется синхронизацией
  antilink        INTEGER NOT NULL DEFAULT 0,
  antispam        INTEGER NOT NULL DEFAULT 0,
  welcome_enabled INTEGER NOT NULL DEFAULT 0,
  welcome_text    TEXT    NOT NULL DEFAULT 'Добро пожаловать в группу, {user}! 👋',
  soft_mode       INTEGER NOT NULL DEFAULT 0, -- варны без автоматического исключения
  created_at      INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at      INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS warns (
  chat_jid   TEXT    NOT NULL,
  user_jid   TEXT    NOT NULL,
  count      INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (chat_jid, user_jid)
);

CREATE TABLE IF NOT EXISTS warn_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_jid   TEXT    NOT NULL,
  user_jid   TEXT    NOT NULL,
  admin_jid  TEXT,          -- NULL, если варн выдан автоматически
  reason     TEXT    NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_warn_log_user ON warn_log (chat_jid, user_jid);

CREATE TABLE IF NOT EXISTS whitelist (
  chat_jid   TEXT    NOT NULL,
  domain     TEXT    NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (chat_jid, domain)
);

CREATE TABLE IF NOT EXISTS badwords (
  chat_jid   TEXT    NOT NULL,
  pattern    TEXT    NOT NULL,
  is_regex   INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (chat_jid, pattern)
);

CREATE TABLE IF NOT EXISTS stats (
  chat_jid TEXT    NOT NULL,
  user_jid TEXT    NOT NULL,
  date     TEXT    NOT NULL,  -- YYYY-MM-DD, локальная дата
  messages INTEGER NOT NULL DEFAULT 0,
  deleted  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (chat_jid, user_jid, date)
);

CREATE TABLE IF NOT EXISTS mutes (
  chat_jid TEXT    PRIMARY KEY,
  until    INTEGER NOT NULL   -- unix-время в миллисекундах
);

-- Маппинг LID ↔ телефонный JID (эпоха LID-адресации в Baileys v7).
CREATE TABLE IF NOT EXISTS lid_mappings (
  lid        TEXT    PRIMARY KEY,
  pn         TEXT    NOT NULL,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_lid_mappings_pn ON lid_mappings (pn);

-- Журнал срабатываний модерации (для живого лога веб-панели).
CREATE TABLE IF NOT EXISTS admin_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_jid   TEXT    NOT NULL,
  user_jid   TEXT    NOT NULL,
  kind       TEXT    NOT NULL,   -- link|spam|badword|warn|kick|ban|mute|unmute|announce|settings|clear
  detail     TEXT    NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_admin_log_id ON admin_log (id);
CREATE INDEX IF NOT EXISTS idx_admin_log_chat ON admin_log (chat_jid, id);

-- Объявления и рассылки.
-- target_jids: JSON-массив JID групп или строка 'all'.
-- schedule: NULL — разовое; иначе JSON {"time":"HH:MM","days":[1,3,5]} (0=воскресенье).
CREATE TABLE IF NOT EXISTS announcements (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT    NOT NULL DEFAULT '',
  content      TEXT    NOT NULL,
  target_jids  TEXT    NOT NULL,           -- 'all' | '["123@g.us", ...]'
  mention_all  INTEGER NOT NULL DEFAULT 0,
  pin_message  INTEGER NOT NULL DEFAULT 0,
  schedule     TEXT,                        -- NULL | JSON {"time":"HH:MM","days":[0..6]}
  status       TEXT    NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending','sent','active','paused')),
  last_sent_at INTEGER,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_announcements_status ON announcements (status);

-- Ключи недавних сообщений (без текста) для очистки чата.
CREATE TABLE IF NOT EXISTS message_log (
  chat_jid   TEXT    NOT NULL,
  message_id TEXT    NOT NULL,
  sender_jid TEXT    NOT NULL,
  from_me    INTEGER NOT NULL,
  raw_key    TEXT,
  sent_at    INTEGER NOT NULL,             -- unix-время в миллисекундах
  PRIMARY KEY (chat_jid, message_id)
);
CREATE INDEX IF NOT EXISTS idx_message_log_sent ON message_log (sent_at);

-- FAQ по группам (вопрос-ответ для помощника).
CREATE TABLE IF NOT EXISTS faq (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_jid   TEXT    NOT NULL,
  question   TEXT    NOT NULL,
  answer     TEXT    NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_faq_chat ON faq (chat_jid);
`;
//# sourceMappingURL=schema.js.map