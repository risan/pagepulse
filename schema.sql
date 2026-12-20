-- Fresh install. Upgrading an existing v1 database? Run migrations/0002_v2.sql instead.

CREATE TABLE IF NOT EXISTS sites (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  domain TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS page_stats (
  site TEXT NOT NULL,
  slug TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (site, slug)
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site TEXT NOT NULL,
  type TEXT NOT NULL,
  slug TEXT NOT NULL,
  path TEXT NOT NULL,
  referrer TEXT,
  source_group TEXT NOT NULL,
  country TEXT,
  city TEXT,
  region TEXT,
  timezone TEXT,
  colo TEXT,
  browser TEXT,
  os TEXT,
  device TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  value INTEGER NOT NULL DEFAULT 1,
  visitor_hash TEXT,
  engaged_ms INTEGER,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT
);

CREATE INDEX IF NOT EXISTS idx_events_site_time ON events(site, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_events_visitor ON events(visitor_hash, slug);

-- One random salt per UTC day for the cookieless visitor hash; old days are deleted.
CREATE TABLE IF NOT EXISTS salts (
  day TEXT PRIMARY KEY,
  salt TEXT NOT NULL
);
