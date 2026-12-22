-- Pagepulse: public list of popular pages, and removing a site without losing its data.
-- Run ONCE on the D1 database BEFORE deploying this release.
-- ALTER TABLE ... ADD COLUMN is not idempotent: a second run fails with "duplicate column name".

ALTER TABLE sites ADD COLUMN popular INTEGER NOT NULL DEFAULT 0;

ALTER TABLE sites ADD COLUMN removed_at TEXT;
