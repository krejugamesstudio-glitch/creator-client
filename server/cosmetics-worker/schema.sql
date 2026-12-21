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
