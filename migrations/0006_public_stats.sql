-- Pagepulse: public statistics page of a site, off until its owner switches it on.
-- Run ONCE on the D1 database BEFORE deploying this release.
-- ALTER TABLE ... ADD COLUMN is not idempotent: a second run fails with "duplicate column name".

ALTER TABLE sites ADD COLUMN public_stats INTEGER NOT NULL DEFAULT 0;

-- The last numbers of each public statistics page, so many readers cause few reads. Safe to empty.
CREATE TABLE IF NOT EXISTS public_reports (
  site TEXT NOT NULL,
  period TEXT NOT NULL,
  report TEXT,
  refresh_at TEXT NOT NULL,
  PRIMARY KEY (site, period)
);
