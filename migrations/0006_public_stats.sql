-- Pagepulse: public statistics page of a site, off until its owner switches it on.
-- Run ONCE on the D1 database BEFORE deploying this release.
-- ALTER TABLE ... ADD COLUMN is not idempotent: a second run fails with "duplicate column name".

ALTER TABLE sites ADD COLUMN public_stats INTEGER NOT NULL DEFAULT 0;
