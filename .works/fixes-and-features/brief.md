# Fixes and features, December 2026

Goal: correct eight counting and privacy problems, and add five features, without making the
tracker heavier for readers or redesigning the dashboard.
Risk: high (stored production data, concurrency, site removal). Slice 1 is normal risk.

Context: a cookieless analytics Worker on D1. One production site (`risanb.com`, low traffic), one
owner. Dashboard behind Cloudflare Access. The tracker has a hard 2,048-byte gzip build limit
(1,871 used). The owner wants compact inline controls, no redesign, and no extra tracker requests.

## Criteria

Slice 1, report accuracy
- AC1 A view with no referrer whose `utm_source` is a known AI assistant host counts as AI
  assistants. Rows already stored as `campaign` with such a host report the same way. Other tags
  stay Campaigns. Proven by ingest and breakdown tests.
- AC2 threads.com, Mistral, Meta AI, copilot.com, NotebookLM and the Android apps of Google, Gmail,
  Reddit, LinkedIn, X, Facebook, Instagram and YouTube get their name and channel, for new and
  stored rows. Proven by parser and breakdown tests.
- AC3 `country=T1` filters and excludes; a Cubot phone is recorded. Proven by tests.
- AC4 The live number comes from its own uncached endpoint, follows the report filters, and
  refreshes every 60 s while the tab is visible. Proven by worker tests and a browser check.
- AC5 Hashed dashboard assets are sent `private, max-age=31536000, immutable`; HTML, unhashed files
  and everything refused by Access stay `no-store`. Proven by tests.
- AC6 GitHub Actions runs typecheck, lint, format check and tests on each PR.

Slice 2, ingest
- AC7 `/v1.2/` and `/v12/` have different page IDs. Raw non-Latin paths get the same ID as their
  percent-encoded form. Every path made of letters, digits, `_`, `-`, `/` or percent escapes keeps
  its present ID. Proven by a table test of old and new IDs.
- AC8 One visitor adds at most 10 likes per page per UTC day, also with simultaneous requests.
  Extra likes return 200 with the unchanged totals. Proven by tests with parallel requests.
- AC9 New events store no region, time zone or colo. Proven by an ingest test.

Slice 3, sites and popular posts (migration 0004)
- AC10 Sites shows last view and views in the last 24 hours, and flags a site silent for 48 hours.
- AC11 A site can be renamed. Removing it needs its domain typed, stops collection, and keeps the
  data: adding the domain again brings the reports back. Both need the dashboard's own Origin.
- AC12 `GET /api/v1/popular?site=&limit=&prefix=` returns slugs with views and likes, ordered by the
  permanent counters, only for sites that switched it on. Off by default, because it lists page IDs
  that were not public before. Cached 10 minutes.

Slice 4, reader signals
- AC13 `?pagepulse=ignore` on the site turns counting off for that browser and `?pagepulse=count`
  turns it on again. The parameter is removed from the address. Counters still display. Nothing is
  stored for other readers. Sites offers both links.
- AC14 A page whose script tag has `data-missing` reports a missing page once. The dashboard lists
  missing paths with the linking website or own page. Page views and counters do not change.
- AC15 The tracker stays within 2,048 gzip bytes.

Slice 5, email (migration 0005)
- AC16 Each Monday from 08:00 owner time, one email summarises the previous Monday to Sunday for all
  sites: totals, change, top pages, sources, insights.
- AC17 A spike email goes out when a site's last 24 hours reach 50 views and 3 times its median day
  of the previous 28 days, at most once per site in 48 hours.
- AC18 Repeated or overlapping cron runs send one email. A failed send is retried on the next run.
- AC19 With no `REPORT_EMAIL`, no sender or no binding, nothing is sent. Tests and local runs only
  use a fake or simulated binding.

## Decisions

- Page IDs (AC7): allow `.`, `~`, `+`, `@`, `!`, `$`, `&`, `'`, `(`, `)`, `*`, `,`, `;`, `=` and `:`
  too. Raw non-ASCII is percent-encoded, then `%` is dropped as now, which is what browsers already
  produce. No counter migration: none of the 110 sitemap paths of risanb.com has such a character.
  An explicit slug from the meta tag follows the same rule. (agent)
- Likes (AC8): 10 per visitor, page and day (user accepted). One D1 batch, which runs as a
  transaction: first the counter upsert adds `MAX(0, MIN(count, 10 - used))`, with `used` summed from
  `events` through `idx_events_visitor`; then the event insert applies the same expression and skips
  zero. The counter goes first so that both statements see the same `used`.
- Region, time zone, colo: stop writing, keep the old columns and values. Dropping them rewrites
  the table and cannot be undone. (agent)
- Removing a site deletes only its `sites` row. Unknown sites are refused at ingest already. (agent)
- Migration 0004 adds `sites.popular INTEGER NOT NULL DEFAULT 0`. Migration 0005 adds
  `CREATE TABLE IF NOT EXISTS notifications (site, kind, period, claimed_at, sent_at,
  PRIMARY KEY (site, kind, period))`. Each runs before its deploy, with the owner's yes.
- Missing pages: `events` rows with `type = 'missing'`. `path` is the missing path; `referrer` is
  the host, or the own page's path for internal links. Every existing query filters by type.
- Email dedupe: one hourly cron. A run claims its period with a conditional insert, sends, then sets
  `sent_at`. A failed send deletes the claim. A claim older than 30 minutes without `sent_at` can be
  taken over: a crash between send and mark may send twice, which is better than never.
- The spike check reads the 24-hour count first and the 28-day baseline only above 50 views.
- `REPORT_EMAIL` is a secret, so deploys keep it and the address stays out of git. Sender, time zone
  and dashboard address are plain `vars`.
- Out of scope: daily summary tables, erasing stored region data, page titles, open or click
  tracking, Search Console.

## Slices

1. pagepulse, `fix/report-accuracy`: AC1-AC6 (after: none)
2. pagepulse, `fix/ingest-limits`: AC7-AC9 (after: 1)
3. pagepulse, `feat/sites-popular`: AC10-AC12 (after: 2)
4. pagepulse, `feat/reader-signals`: AC13-AC15 (after: 3). Then risanb.com: its 404 page swaps
   `data-auto="false"` for `data-missing`.
5. pagepulse, `feat/email-reports`: AC16-AC19 (after: 3)
