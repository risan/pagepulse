# Upgrading

Get the new code, change the database if needed, then deploy. Always change the database **before** you
deploy.

## Change the database

Run the files that your database does not have yet, in this order:

| File | Needed when |
| :--- | :--- |
| [`0002_v2.sql`](../migrations/0002_v2.sql) | `events` has no column `visitor_hash` |
| [`0003_scroll_and_slug_index.sql`](../migrations/0003_scroll_and_slug_index.sql) | `events` has no column `scroll_depth` |
| [`0004_sites.sql`](../migrations/0004_sites.sql) | `sites` has no column `removed_at` |
| [`0005_notifications.sql`](../migrations/0005_notifications.sql) | there is no table `notifications` |

See which columns and tables you have:

```bash
npx wrangler d1 execute cf-analytics --remote --command "PRAGMA table_info(events)"
npx wrangler d1 execute cf-analytics --remote --command "PRAGMA table_info(sites)"
npx wrangler d1 execute cf-analytics --remote --command "PRAGMA table_info(notifications)"
```

Run each missing file **once**:

```bash
npx wrangler d1 execute cf-analytics --remote --file=migrations/0005_notifications.sql
```

A second run of 0002, 0003, or 0004 fails with "duplicate column name". Then the change is already there.

Then deploy:

```bash
npm ci
npm run deploy
```

After you remove a site in the dashboard, do not go back to a version without `0004_sites.sql`. It would
start counting that site again.

## Page IDs with symbols

Older versions left symbols such as `.`, `+`, and `@` out of page IDs. They counted `/v1.2/` as `v12`. Now
the ID is `v1.2`, so such a page starts a new counter. This query lists the IDs that may change, with every
address behind them:

```sql
SELECT site, slug, GROUP_CONCAT(DISTINCT path) AS paths, COUNT(*) AS events FROM events
WHERE type IN ('view', 'like')
GROUP BY site, slug HAVING MAX(path GLOB '*[^a-zA-Z0-9_/%-]*') = 1;
```

The query can miss IDs with a symbol that you set yourself. Check those by hand.

If every address behind an ID gets the same new ID, you can keep its count. A few minutes after the deploy,
move the rows in `events` and `page_stats` to the new ID in one transaction. Add the numbers together if the
new ID already has a row. Going back to the old version needs the reverse. Leave an ID that several pages
shared, and one that you set yourself without a symbol.

## From version 1

- Delete the old secret with `npx wrangler secret delete ADMIN_TOKEN`. Pagepulse no longer reads it.
- Visitors, bounce rate, time on page, and campaigns start on the day of the upgrade. Older views have no
  visitor hash.
- Version 1 stored one row per like request, not its count. So older likes count as 1 per request.
