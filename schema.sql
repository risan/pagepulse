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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_events_site_time ON events(site, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_events_site_slug ON events(site, slug);
CREATE INDEX IF NOT EXISTS idx_events_site_country ON events(site, country);
CREATE INDEX IF NOT EXISTS idx_events_site_city ON events(site, city);
CREATE INDEX IF NOT EXISTS idx_events_site_source ON events(site, source_group);
CREATE INDEX IF NOT EXISTS idx_events_site_path ON events(site, path);

INSERT OR IGNORE INTO sites (id, name, domain) VALUES ('risanb.com', 'Risan Bagja (Code)', 'risanb.com');
INSERT OR IGNORE INTO sites (id, name, domain) VALUES ('blog.risanb.com', 'Personal Blog', 'blog.risanb.com');
