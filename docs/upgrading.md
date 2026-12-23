# Upgrading

1. Get the new code, and keep your own values in `wrangler.jsonc`: the Worker's `name`, the `database_id`, and
   `vars`.
2. Run `npm ci`.
3. Change the database, if the new version needs it. Do this **before** you deploy, and before you push if
   Cloudflare deploys your pushes.
4. Run `npm run deploy`.

## Change the database

Run the files that your database does not have yet, in this order:

| File | It adds |
| :--- | :--- |
| [`0002_v2.sql`](../migrations/0002_v2.sql) | to `events`: `value`, `visitor_hash`, `engaged_ms`, `utm_source`, `utm_medium`, `utm_campaign`; the table `salts` |
| [`0003_scroll_and_slug_index.sql`](../migrations/0003_scroll_and_slug_index.sql) | to `events`: `scroll_depth` and an index |
| [`0004_sites.sql`](../migrations/0004_sites.sql) | to `sites`: `popular` and `removed_at` |
| [`0005_notifications.sql`](../migrations/0005_notifications.sql) | the table `notifications` |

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

If a run fails with "duplicate column name", a part of that file is already there. Compare your tables with the
list above, and run only the missing lines of the file.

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

- The old Worker was named `cf-analytics`. Keep your old `name` in `wrangler.jsonc`. With a new name you get a
  second Worker, without your domain and secrets.
- The dashboard needs [Cloudflare Access](../README.md#5-protect-the-dashboard) now. After you can sign in, delete
  the old token with `npx wrangler secret delete ADMIN_TOKEN`.
- `/api/v1` routes need a `site`, and requests that write need the `Origin` of that site. The old report route
  `/api/v1/analytics/breakdown` is gone.
- Visitors, bounce rate, time on page, and campaigns start on the day of the upgrade. Older views have no
  visitor hash.
- Version 1 stored one row per like request, not its count. So older likes count as 1 per request.
