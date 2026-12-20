-- one row per player who wears (or wore) the Midas statrack
CREATE TABLE IF NOT EXISTS midas (
  uuid TEXT PRIMARY KEY,   -- 32 hex characters, no dashes
  kills INTEGER NOT NULL DEFAULT 0,
  worn INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL DEFAULT 0
);
