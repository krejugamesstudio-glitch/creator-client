-- one row per player who wears (or wore) the Midas statrack
CREATE TABLE IF NOT EXISTS midas (
  uuid TEXT PRIMARY KEY,   -- 32 hex characters, no dashes
  kills INTEGER NOT NULL DEFAULT 0,
  worn INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL DEFAULT 0
);

-- every statrack: which one is worn and the kills of each (0.15.36+)
CREATE TABLE IF NOT EXISTS statracks (
  uuid TEXT PRIMARY KEY,
  worn TEXT NOT NULL DEFAULT '',
  midas INTEGER NOT NULL DEFAULT 0,
  glitch INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL DEFAULT 0
);

-- card (wizytowka), friends and chat (0.15.37+)
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, uuid TEXT NOT NULL, name TEXT NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_uuid ON sessions (uuid);
CREATE TABLE IF NOT EXISTS profiles (uuid TEXT PRIMARY KEY, name TEXT NOT NULL, name_lc TEXT NOT NULL, card TEXT NOT NULL DEFAULT '{}',
  stats TEXT NOT NULL DEFAULT '{}', equipped TEXT NOT NULL DEFAULT '{}', seen INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS profiles_name ON profiles (name_lc);
CREATE TABLE IF NOT EXISTS friends (owner TEXT NOT NULL, friend TEXT NOT NULL, state TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (owner, friend));
CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, sender TEXT NOT NULL, receiver TEXT NOT NULL, body TEXT NOT NULL,
  created INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS messages_pair ON messages (sender, receiver, id);
CREATE INDEX IF NOT EXISTS messages_to ON messages (receiver, read);

-- help tickets, staff, notifications (0.15.43+)
CREATE TABLE IF NOT EXISTS tickets (id INTEGER PRIMARY KEY AUTOINCREMENT, uuid TEXT NOT NULL, name TEXT NOT NULL, topic TEXT NOT NULL, status TEXT NOT NULL,
  claimed_by TEXT, claimed_name TEXT, version TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL, unread_user INTEGER NOT NULL DEFAULT 0, unread_staff INTEGER NOT NULL DEFAULT 0,
  hidden_user INTEGER NOT NULL DEFAULT 0); -- hidden_user: the player removed this closed ticket from their own list
CREATE INDEX IF NOT EXISTS tickets_uuid ON tickets (uuid, updated);
CREATE INDEX IF NOT EXISTS tickets_status ON tickets (status, updated);
CREATE TABLE IF NOT EXISTS ticket_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, ticket INTEGER NOT NULL, sender TEXT NOT NULL, name TEXT NOT NULL, staff INTEGER NOT NULL DEFAULT 0, body TEXT NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ticket_messages_t ON ticket_messages (ticket, id);
CREATE TABLE IF NOT EXISTS staff (uuid TEXT PRIMARY KEY, name TEXT NOT NULL, added INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, uuid TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, ticket INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS notifications_uuid ON notifications (uuid, id);

-- Creo AI: daily budget and per-player limits (0.15.46+)
CREATE TABLE IF NOT EXISTS creo_usage (day TEXT PRIMARY KEY, neurons REAL NOT NULL DEFAULT 0, answers INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS creo_calls (uuid TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS creo_calls_uuid ON creo_calls (uuid, at);

-- warnings: 1 h, 1 day, 1 week, 1 month, 6 months without Pomoc; the 6th is a permanent ban (0.15.48+)
CREATE TABLE IF NOT EXISTS warnings (id INTEGER PRIMARY KEY AUTOINCREMENT, uuid TEXT NOT NULL, name TEXT NOT NULL, level INTEGER NOT NULL, reason TEXT NOT NULL,
  by_uuid TEXT NOT NULL, by_name TEXT NOT NULL, auto INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, until INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS warnings_uuid ON warnings (uuid, id);

-- the Creator Client account: platforms, settings, wardrobe and profiles on every computer (0.15.54+)
CREATE TABLE IF NOT EXISTS accounts (uuid TEXT PRIMARY KEY, data TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 1, updated INTEGER NOT NULL);

-- the staff's private room with Creo in each ticket; the player never gets these rows (0.15.57+)
CREATE TABLE IF NOT EXISTS ticket_orders (id INTEGER PRIMARY KEY AUTOINCREMENT, ticket INTEGER NOT NULL, sender TEXT NOT NULL, name TEXT NOT NULL,
  kind TEXT NOT NULL, body TEXT NOT NULL, action TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ticket_orders_t ON ticket_orders (ticket, id);
