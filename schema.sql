-- Fresh install. Upgrading an existing database? Run the files in migrations/ instead (see docs/upgrading.md).

CREATE TABLE IF NOT EXISTS sites (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  domain TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  -- 1 when anyone may read the list of the site's most viewed pages.
  popular INTEGER NOT NULL DEFAULT 0,
  -- Set when the owner removed the site. Its data stays, and adding the domain again brings it back.
  removed_at TEXT,
  -- 1 when anyone may open the site's statistics page at /public/<id>.
  public_stats INTEGER NOT NULL DEFAULT 0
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
  -- region, timezone and colo are no longer written: no report used them.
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
  utm_campaign TEXT,
  scroll_depth INTEGER
);

CREATE INDEX IF NOT EXISTS idx_events_site_time ON events(site, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_events_site_slug_time ON events(site, slug, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_events_visitor ON events(visitor_hash, slug);

-- One random salt per UTC day for the cookieless visitor hash; old days are deleted.
CREATE TABLE IF NOT EXISTS salts (
  day TEXT PRIMARY KEY,
  salt TEXT NOT NULL
);

-- One row per email: kind "weekly" with an empty site, or "spike" for each site. A run claims the row
-- before it sends, so runs at the same time send one email.
CREATE TABLE IF NOT EXISTS notifications (
  site TEXT NOT NULL,
  kind TEXT NOT NULL,
  claim TEXT,
  claimed_at TEXT,
  sent_period TEXT,
  sent_at TEXT,
  PRIMARY KEY (site, kind)
);

-- The last numbers of each public statistics page, so many readers cause few reads. Safe to empty.
CREATE TABLE IF NOT EXISTS public_reports (
  site TEXT NOT NULL,
  period TEXT NOT NULL,
  report TEXT,
  refresh_at TEXT NOT NULL,
  PRIMARY KEY (site, period)
);
