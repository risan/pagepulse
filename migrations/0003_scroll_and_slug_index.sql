-- cf-analytics: add scroll depth tracking and single-page breakdown index.
-- Run ONCE on the D1 database BEFORE deploying this release.
-- ALTER TABLE ... ADD COLUMN is not idempotent: a second run fails with "duplicate column name".

ALTER TABLE events ADD COLUMN scroll_depth INTEGER;

CREATE INDEX IF NOT EXISTS idx_events_site_slug_time ON events(site, slug, created_at DESC);
