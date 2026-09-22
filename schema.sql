-- cf-analytics D1 Schema
-- Multi-site privacy-friendly web analytics & reactions

-- 1. Authorized sites registry
CREATE TABLE IF NOT EXISTS sites (
  id TEXT PRIMARY KEY,               -- e.g. 'risanb.com', 'blog.risanb.com'
  name TEXT NOT NULL,                -- e.g. 'Risan Bagja Technical Blog'
  domain TEXT NOT NULL,              -- e.g. 'risanb.com'
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Fast counter cache (sub-millisecond lookups for article badges)
CREATE TABLE IF NOT EXISTS page_stats (
  site TEXT NOT NULL,
  slug TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (site, slug)
);

-- 3. Granular analytics event log (for 1d, 7d, 30d, 90d breakdowns)
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site TEXT NOT NULL,
  type TEXT NOT NULL,                -- 'view' | 'like'
  slug TEXT NOT NULL,                -- e.g. 'bundling-your-javascript-library-with-rollup'
  path TEXT NOT NULL,                -- e.g. '/posts/bundling-your-javascript-library-with-rollup/'
  referrer TEXT,                     -- normalized host: 'google.com', 'github.com', 'direct'
  source_group TEXT NOT NULL,        -- 'search' | 'social' | 'direct' | 'internal' | 'other'
  country TEXT,                      -- CF edge: 'US', 'ID', 'DE', 'SG'
  city TEXT,                         -- CF edge: 'Jakarta', 'San Francisco', 'Tokyo'
  region TEXT,                       -- CF edge: 'West Java', 'CA'
  timezone TEXT,                     -- CF edge: 'Asia/Jakarta', 'America/Los_Angeles'
  colo TEXT,                         -- CF data center: 'CGK', 'SJC', 'FRA'
  browser TEXT,                      -- 'Chrome', 'Safari', 'Firefox', 'Edge', 'Other'
  os TEXT,                           -- 'macOS', 'Windows', 'iOS', 'Android', 'Linux', 'Other'
  device TEXT,                       -- 'desktop', 'mobile', 'tablet'
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Performance indices for range & aggregation queries
CREATE INDEX IF NOT EXISTS idx_events_site_time ON events(site, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_events_site_slug ON events(site, slug);
CREATE INDEX IF NOT EXISTS idx_events_site_country ON events(site, country);
CREATE INDEX IF NOT EXISTS idx_events_site_city ON events(site, city);
CREATE INDEX IF NOT EXISTS idx_events_site_source ON events(site, source_group);
CREATE INDEX IF NOT EXISTS idx_events_site_path ON events(site, path);

-- Seed default initial site
INSERT OR IGNORE INTO sites (id, name, domain)
VALUES ('risanb.com', 'Risan Bagja', 'risanb.com');
