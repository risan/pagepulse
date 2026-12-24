# Upgrading

You need [Node.js](https://nodejs.org) 24 and Git on your computer. If you used the deploy button, first clone
your copy from GitHub or GitLab, and run
`npm ci` and `npx cf auth login` in its folder.

1. Get the new code, and keep your own values in `cloudflare.config.ts`: the Worker's `name`, the three values for
   the emails, and the ID of your database if you put it there.
   Do you still have a `wrangler.jsonc`? Then [move to `cf`](#from-wrangler-to-cf) first.
2. Run `npm ci`.
3. Change the database, if the new version needs it. Do this **before** you deploy, and before you push if
   Cloudflare deploys your pushes.
4. Push the change if Cloudflare deploys your pushes. Otherwise run `npm run deploy`, or
   `npm run deploy:backups` if you use [backups](./setup.md#backups).

## Change the database

Run the files that your database does not have yet, in this order:

| File | It adds |
| :--- | :--- |
| [`0002_v2.sql`](../migrations/0002_v2.sql) | to `events`: `value`, `visitor_hash`, `engaged_ms`, `utm_source`, `utm_medium`, `utm_campaign`, and the index `idx_events_visitor`; the table `salts`. It removes five older indexes |
| [`0003_scroll_and_slug_index.sql`](../migrations/0003_scroll_and_slug_index.sql) | to `events`: `scroll_depth` and the index `idx_events_site_slug_time` |
| [`0004_sites.sql`](../migrations/0004_sites.sql) | to `sites`: `popular` and `removed_at` |
| [`0005_notifications.sql`](../migrations/0005_notifications.sql) | the table `notifications` |
| [`0006_public_stats.sql`](../migrations/0006_public_stats.sql) | to `sites`: `public_stats`; the table `public_reports` |

Find the ID of the database that your Worker uses now: in the Cloudflare dashboard, open **Workers & Pages** → your
Worker → **Bindings**, and open the database behind `DB`. Do not choose it by its name, because an old copy can have
a similar one. Then see which columns, indexes, and tables you have. An empty answer means that a table does not
exist:

```bash
DB=the-id-of-your-database
npx cf d1 query $DB --sql "PRAGMA table_info(events)"
npx cf d1 query $DB --sql "PRAGMA index_list(events)"
npx cf d1 query $DB --sql "PRAGMA table_info(salts)"
npx cf d1 query $DB --sql "PRAGMA table_info(sites)"
npx cf d1 query $DB --sql "PRAGMA table_info(notifications)"
npx cf d1 query $DB --sql "PRAGMA table_info(public_reports)"
```

Run each missing file **once**:

```bash
npx cf d1 query $DB --sql="$(cat migrations/0006_public_stats.sql)"
```

If a run fails with "duplicate column name", a part of that file is already there. Run the lines for the
missing columns one by one, then all `CREATE` and `DROP` statements, each up to its `;`. Those are safe to repeat.

After you remove a site in the dashboard, do not go back to a version without `0004_sites.sql`. It would
start counting that site again.

Going back to a version without `0006_public_stats.sql` hides the public statistics pages. If you remove a site and
add it again with that older version, its page is public again after you upgrade. Check it in the site's settings.

## From Wrangler to cf

Older versions used the tool Wrangler and the file `wrangler.jsonc`. Now Pagepulse uses Cloudflare's newer tool
`cf` and the file `cloudflare.config.ts`. Your database, secrets, and address stay.

1. Copy your own values from `wrangler.jsonc` into `cloudflare.config.ts`: the Worker's `name`, and
   `REPORT_FROM`, `REPORT_TIME_ZONE`, and `DASHBOARD_URL`. The name must be the same as before. With another name,
   you get a second Worker with an empty database.
2. Keep the first `database_id`: [set it as the ID of your database](./setup.md#fix-the-database-id).
3. Do your websites load the script from a `*.workers.dev` address? Then change `workersDev` in
   `cloudflare.config.ts` to `true`. Otherwise the next deploy switches that address off, and counting stops.
4. Did you use previews with your own test database? Then put its name and ID into the `isPreview` part of
   `cloudflare.config.ts`, and set `previewUrls` to `true`. In Cloudflare, change the preview command to
   `npx cf previews deploy`. If you did not, turn off **Enable Preview Builds** under **Settings** → **Builds** →
   **Branch control**.
5. Delete `wrangler.jsonc`, and run `npm ci`.
6. Does Cloudflare deploy your pushes? Then open **Workers & Pages** → your Worker → **Settings** → **Builds**
   before you push. Leave the build command empty. The deploy command is `npm run deploy`, or
   `npm run deploy:backups` if you use [backups](./setup.md#backups).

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
