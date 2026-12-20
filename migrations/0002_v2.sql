-- cf-analytics v1 -> v2 upgrade.
-- Run ONCE in the D1 Console (or `wrangler d1 execute`) BEFORE deploying v2.
-- ALTER TABLE ... ADD COLUMN is not idempotent: a second run fails with "duplicate column name".
-- Old rows keep value = 1 and have no visitor_hash: like totals before the upgrade stay
-- as event counts, and visitor numbers start from the upgrade day.

ALTER TABLE events ADD COLUMN value INTEGER NOT NULL DEFAULT 1;
ALTER TABLE events ADD COLUMN visitor_hash TEXT;
ALTER TABLE events ADD COLUMN engaged_ms INTEGER;
ALTER TABLE events ADD COLUMN utm_source TEXT;
ALTER TABLE events ADD COLUMN utm_medium TEXT;
ALTER TABLE events ADD COLUMN utm_campaign TEXT;

DROP INDEX IF EXISTS idx_events_site_slug;
DROP INDEX IF EXISTS idx_events_site_country;
DROP INDEX IF EXISTS idx_events_site_city;
DROP INDEX IF EXISTS idx_events_site_source;
DROP INDEX IF EXISTS idx_events_site_path;

CREATE INDEX IF NOT EXISTS idx_events_visitor ON events(visitor_hash, slug);

CREATE TABLE IF NOT EXISTS salts (
  day TEXT PRIMARY KEY,
  salt TEXT NOT NULL
);
