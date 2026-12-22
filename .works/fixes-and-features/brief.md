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
  stored rows, also rows that the first version stored as search or social. Proven by parser and
  breakdown tests.
- AC3 `country=T1` filters and excludes; a Cubot phone is recorded. Proven by tests.
- AC4 The live number comes from its own uncached endpoint, follows the report filters and
  the selected page, and refreshes every 60 s while the tab is visible. Proven by worker tests and a
  browser check.
- AC5 Hashed dashboard assets are sent `private, max-age=31536000, immutable`; HTML, unhashed files
  and everything refused by Access stay `no-store`. Proven by tests.
- AC6 GitHub Actions runs typecheck, lint, format check and tests on each PR.

Slice 2, ingest
- AC7 `/v1.2/` and `/v12/` have different page IDs. Raw non-Latin paths get the same ID as their
  percent-encoded form. Every path made of letters, digits, `_`, `-`, `/` or percent escapes keeps
  its present ID, also when it is cut at 128 characters. Proven by a table test of old and new IDs.
- AC8 One visitor adds at most 10 likes per page per UTC day, also with simultaneous requests.
  Once a request has passed the existing rate limit, extra likes return 200 with the unchanged
  totals. Proven by tests: first like, earlier views, partial and used-up allowance, parallel calls.
- AC9 New events store no region, time zone or colo. Proven by an ingest test.

Slice 3, sites and popular posts (migration 0004)
- AC10 Sites shows last view and views in the last 24 hours, and flags a site silent for 48 hours.
  A site without any view says so and is not flagged.
- AC11 A site can be renamed. Removing it needs its domain typed, stops collection, and keeps the
  data: adding the domain again brings the reports back, with the public list off. Both need the
  dashboard's own Origin.
- AC12 `GET /api/v1/popular?site=&limit=&prefix=` returns slugs with views and likes, ordered by the
  permanent counters, only for sites that switched it on. Off by default, because it lists page IDs
  that were not public before. Switching it off or removing the site works at once.

Slice 4, reader signals
- AC13 `?pagepulse=ignore` on the site turns counting off for that browser and `?pagepulse=count`
  turns it on again, for views, reading time, outbound clicks and likes. The parameter is removed from the address. Counters still display. Nothing is
  stored for other readers. Sites offers both links; they ship with slice 5, which
  goes live at least an hour after slice 4 and the blogs' own changes, because browsers may keep the
  old tracker that long.
- AC14 A page whose script tag has `data-missing` reports a missing page once and is not counted as
  a view. The dashboard lists missing paths with the linking website or own page, also in a period
  without any view. Page views and counters do not change.
- AC15 The tracker stays within 2,048 gzip bytes.

Slice 5, email (migration 0005)
- AC16 One email summarises the last full Monday to Sunday (owner time) for all sites: views,
  visitors and likes with the change from the week before, top pages and top sources. It is due from
  Monday 08:00 and stays due until it is sent or the next week's email replaces it.
- AC17 A spike email goes out when a site's last 24 hours have at least 50 views and at least 3
  times its median day of the 28 days before those 24 hours, counting days without views as 0. Days
  that ended before the site's first view are left out: as zeros they would give each new busy site
  one false alert when it is 14 days old. A site needs 14 days since its first view. After a sent spike email, that site sends no other for 48
  hours.
- AC18 Repeated or overlapping cron runs send one email. After a failed send the next run tries
  again: the weekly email always, a spike only while it still qualifies. One exception: if the mail
  service takes the email but the Worker stops before saving that, a second copy may follow.
- AC19 With no `REPORT_EMAIL`, no sender or no binding, nothing is sent. Tests and local runs only
  use a fake or simulated binding.

## Decisions

- Page IDs (AC7): also allow `.`, `~`, `+`, `@`, `!`, `$`, `&`, `'`, `(`, `)`, `*`, `;` and `=`. Comma
  and colon stay dropped: the batch stats API splits on commas and the dashboard uses `slug:`.
  Order: in a path, percent-encode what a browser encodes (non-ASCII, space, `"<>{}^` and backtick);
  in an explicit slug only non-ASCII, so its spaces stay dropped as today. Broken surrogate pairs are
  replaced first, so encoding cannot throw. Then cut at 128, drop the rest, lowercase. An explicit
  slug is lowercased before the encoding, as the tracker does when it reads counters. (agent)
- Old counters (AC7): before the deploy, a read-only query lists the stored view and like paths whose
  ID changes. None of the sitemap paths of either blog (110 and 172) has such a character, and
  risanb.com's explicit slugs are the last part of those paths. If the query finds a page, its
  counter and events are moved, not copied, to the new ID with the owner's yes; a counter that mixes
  two pages stays where it is. A move happens right after the deploy, and a rollback would need it
  reversed. Without affected pages none of this applies.
- Likes (AC8): 10 per visitor, page and day (user accepted). One D1 batch, which runs as a
  transaction: first the counter upsert adds `MAX(0, MIN(count, 10 - used))`, then the event insert
  applies the same expression and skips zero. `used` is `COALESCE(SUM(value), 0)` over the `like`
  events of that visitor hash, slug and site, through `idx_events_visitor`. The hash changes at
  midnight UTC, so the allowance does too.
- Region, time zone, colo: stop writing, keep the old columns and values. Dropping them rewrites
  the table and cannot be undone. (agent)
- Removing a site sets `sites.removed_at`. Every lookup skips such a row, so ingest, stats and
  reports refuse the site, and the report looks up the site before its cache. Adding the domain
  again clears it, so a site keeps its ID. A request that passed the check just before the removal
  may still store its event, which changes nothing. Code from before this slice would collect for a
  removed site again, so a rollback after a removal must keep this rule. (agent)
- The popular list reads the site row on every request and caches only the result, for 10 minutes,
  inside the Worker. The response itself is `no-store`. The cache key holds only the site
  ID and the cleaned prefix: 100 pages are kept and cut to the limit. The prefix is a range on the
  page ID, so the index limits what an unknown caller can make the database read, and each address
  has the rate limit of the write routes. A leading slash is ignored on both sides.
- Site activity (AC10) is its own request, made only by the Sites page. Per site it reads the newest
  view and the last 24 hours through `idx_events_site_time`. A site that only gets other events would
  read more; at this traffic an extra index costs more writes than it saves.
- Migration 0004 adds `sites.popular INTEGER NOT NULL DEFAULT 0` and `sites.removed_at TEXT`.
  Migration 0005 adds `notifications (site TEXT NOT NULL, kind TEXT NOT NULL, claim TEXT, claimed_at
  TEXT, sent_period TEXT, sent_at TEXT, PRIMARY KEY (site, kind))`. `schema.sql` and the
  fresh-versus-upgraded test change with them. Each runs on the preview database before the pull
  request opens and on production before the merge, after a check that it has not run yet, with the
  owner's yes. Both only add, so
  old code keeps working.
- Missing pages: `events` rows with `type = 'missing'`. `path` is the missing path; `referrer` is
  the host, or the own page's path for internal links. Every existing query filters by type. `slug`
  is the fixed value `missing`, because a path can clean to nothing. The tracker handles `data-missing` before `data-auto`, waits for a
  prerendered page to open as views do, and then stops. The 404 page keeps
  `data-auto="false"` next to it, so a cached older script still counts nothing.
- Ignoring own visits is read when a page loads, in its own `try`, so blocked storage never stops the
  tracker. risanb.com's like button posts by itself, so it
  checks the same localStorage key on click and before sending: an ignored click is not counted, kept
  or charged to the reader's own limit.
- Email dedupe: one hourly cron, one `notifications` row per site and kind (`''` as the site of the
  weekly email). One conditional upsert takes the claim: not while another claim is younger than 30
  minutes, not when `sent_period` is this week (weekly), not within 48 hours of `sent_at` (spike).
  Marking sent or failed needs the same claim token. A crash between send and mark may send twice,
  which is better than never. (agent)
- Email queries are their own small set, grouped over all sites, because the full report needs 26
  statements per site and the free plan allows 50 per run. Week and day limits come from the owner's
  time zone, not from the report presets.
- `REPORT_EMAIL` is a secret, so deploys keep it and the address stays out of git. Sender, time zone
  and dashboard address are plain `vars`.
- Out of scope: daily summary tables, erasing stored region data, page titles, open or click
  tracking, Search Console.

## Slices

1. pagepulse, `fix/report-accuracy`: AC1-AC6 (after: none)
2. pagepulse, `fix/ingest-limits`: AC7-AC9 (after: 1)
3. pagepulse, `feat/sites-popular`: AC10-AC12 (after: 2)
4. pagepulse, `feat/reader-signals`: AC13-AC15 (after: 3). Then risanb.com: its 404 page adds
   `data-missing`, and its like button respects the ignore setting. The 404 page of blog.risanb.com
   counts as a normal view today; it gets both attributes too.
5. pagepulse, `feat/email-reports`: AC16-AC19 and the AC13 links (after: 4 live for an hour)
