-- Pagepulse: remembers which emails were sent, so a repeated or overlapping hourly run sends none twice.
-- Run on the D1 database BEFORE deploying this release. A second run changes nothing.

CREATE TABLE IF NOT EXISTS notifications (
  site TEXT NOT NULL,
  kind TEXT NOT NULL,
  claim TEXT,
  claimed_at TEXT,
  sent_period TEXT,
  sent_at TEXT,
  PRIMARY KEY (site, kind)
);
