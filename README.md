# Pagepulse

> Self-hostable, privacy-friendly web analytics and like counter on Cloudflare Workers and D1.

Pagepulse gives personal sites and blogs page-view analytics, live visitors, campaign
tracking, and a like (heart) counter. It sets no cookies, stores no IP addresses, and runs on
the Cloudflare free plan.

---

## Features

- **One script tag**: page views, single-page-app navigation, time on page, scroll depth, and UTM tags are
  tracked automatically.
- **No cookies**: visitors are counted with a hash that changes every day (see
  [Metrics and privacy](#metrics-and-privacy)).
- **Dashboard**: recent and all-time reports; page, channel, referrer, device, browser, and operating-system
  filters; searchable tables; previous-period comparisons; geography; and chart data downloads as CSV.
- **Likes and counters**: exact, permanent view and like counts for your pages.
- **Missing pages**: addresses that showed your 404 page, and the page or website that links there.
- **Emails** (optional): a weekly report, and a message when a site suddenly gets much more traffic.
- **Many sites** on one Worker and one database. Add them from the dashboard.
- **Protected by Cloudflare Access**: no passwords or tokens to manage.

---

## Why D1 over Workers Analytics Engine (WAE)?

| Feature | Cloudflare D1 | Workers Analytics Engine (WAE) |
| :--- | :--- | :--- |
| **Data Retention** | **Permanent (Infinite)** | **90 Days (auto-purged)** |
| **Atomic Updates / Upserts** | **Yes** (`INSERT ... ON CONFLICT`) | No (append-only) |
| **Counters (Likes & Views)** | **Deterministic & Exact** | Statistical / Sampled |
| **Worker Queries** | **Native in-worker binding (`env.DB`)** | Requires external REST API + API Token |
| **Cost** | 5M rows read / 100k rows written per day (Free) | 100k data points written / 10k queries per day (Free) |

D1 was chosen because view counts and likes must be permanent and exact.

**Write cost.** A page view writes about 7 rows: the event and its three index entries, the page
counter and its key, and the time-on-page / scroll-depth update. The free tier's 100,000 row writes a day
therefore cover roughly 14,000 page views a day.

**Read cost.** An uncached breakdown uses several indexed queries over the selected site's time
window and, for comparisons, the period before it. Cost depends on traffic volume, selected period
and filters. The monthly all-time view scans all retained event history for that site and can use
substantially more reads than a recent period. The Worker caches each breakdown in each data center
for 60 seconds (24h, 7d and custom) or 10 minutes (30d, 90d, 12mo and all). Reloading or pressing Refresh
within that time may return the cached snapshot. The response includes its creation time in `generated_at`.

---

## Setup

### 1. Create the database

1. Cloudflare Dashboard → **Storage & Databases** → **D1 SQL Database** → **Create database**.
2. Name it `cf-analytics`. Pick the location closest to most of your visitors.
3. Open the database's **Console** tab and run the SQL:
   - **New install**: paste [`schema.sql`](./schema.sql) and click **Execute**.
   - **Upgrading**: run the files that your database does not have yet, in this order. Paste one,
     click **Execute** **once**, and do this **before** deploying. `PRAGMA table_info(events)` and
     `PRAGMA table_info(sites)` list the columns you have. A second run fails with "duplicate column
     name", because SQLite cannot skip a column that already exists.
     1. [`migrations/0002_v2.sql`](./migrations/0002_v2.sql), when `events` has no `visitor_hash`.
     2. [`migrations/0003_scroll_and_slug_index.sql`](./migrations/0003_scroll_and_slug_index.sql),
        when `events` has no `scroll_depth`. It also adds the `idx_events_site_slug_time` index for
        single-page breakdowns.
     3. [`migrations/0004_sites.sql`](./migrations/0004_sites.sql), when `sites` has no `removed_at`.
        It adds the columns for the public list and for removed sites.
     4. [`migrations/0005_notifications.sql`](./migrations/0005_notifications.sql), when there is no
        `notifications` table. It remembers which emails were sent. Running it again is harmless.

     Older versions also left symbols such as `.`, `+` and `@` out of page ids: they counted
     `/v1.2/` as `v12`. If yours did, such a page now moves to a new counter, `v1.2`. This query lists
     the page ids that may change, with every address they counted. A page id that you set yourself with such
     a symbol may be missing from it, so check those by hand:

     ```sql
     SELECT site, slug, GROUP_CONCAT(DISTINCT path) AS paths, COUNT(*) AS events FROM events
     WHERE type IN ('view', 'like')
     GROUP BY site, slug HAVING MAX(path GLOB '*[^a-zA-Z0-9_/%-]*') = 1;
     ```

     If every address behind an id gets the same new id, you can keep its count. A few minutes
     after deploying, move the id's rows in `events` and `page_stats` to the new id in one
     transaction, adding the numbers together if the new id already has a row. Rolling back needs
     the reverse. Leave an id that several pages shared, and one you set yourself without a symbol.

Put the database ID in `wrangler.jsonc` (`d1_databases[0].database_id`).

### 2. Deploy

Connect the repository in **Workers & Pages** (Workers Builds deploys every push to `main`),
or run `npm run deploy`.

`wrangler.jsonc` already declares everything the Worker needs:

- the D1 binding `DB`;
- two rate limiters per IP address (`EVENT_LIMITER`: 120 requests a minute; `LIKE_LIMITER`:
  30 requests a minute);
- the email binding `EMAIL` and an hourly Cron Trigger, for the [emails](#5-emails-optional);
- Workers Logs (`observability`) for errors only. Invocation logs are off on purpose: they
  would store every request's headers, including the visitor's IP address and user agent.

Optional settings (Worker → **Settings** → **Variables and Secrets**). Add them with the type
**Secret**: a deploy removes plain-text variables that are not in `wrangler.jsonc`.

- `ACCESS_AUD`: the audience (AUD) tag of your Access application (step 3). When it is set,
  the dashboard accepts only that Access application. Without it, any Access application on
  the same hostname can open the dashboard.
- `DEFAULT_SITE`: only the old `/api/views`, `/api/likes`, and `/api/stats` routes use it,
  when a request has no `site` (default `risanb.com`).

If you used v1, delete the old `ADMIN_TOKEN` secret (Worker → **Settings** → **Variables and
Secrets**). v2 does not read it.

Add a custom domain such as `stats.example.com` under Worker → **Settings** → **Domains &
Routes**.

### 3. Protect the dashboard with Cloudflare Access

The dashboard (`/dashboard` and everything under it) opens only for requests that Cloudflare
Access has signed in. Without Access it answers **403**. Access is free for up to 50 users.

1. Cloudflare Dashboard → **Zero Trust** → **Access** → **Applications** → **Add an
   application** → **Self-hosted**.
2. Domain: `stats.example.com`, path: `dashboard`.
3. Add a policy: Action **Allow**, Include → **Emails** → your email address.
4. Save, then open `https://stats.example.com/dashboard` and sign in.
5. Optional, recommended: open the application again, copy its **Application Audience (AUD)
   Tag** (on its overview page), and add it to the Worker as the secret `ACCESS_AUD`.

Keep the Access application on the `dashboard` path only. The tracker and the public API
(`/script.js`, `/api/...`) must stay reachable without signing in.

> **Warning:** do not turn on the Worker-level "Enable Cloudflare Access" switch for every
> domain of the Worker. It puts the whole Worker behind a login, including `/script.js` and
> `/api/...`, and tracking stops. Use the self-hosted application on the `dashboard` path for
> your custom domain, as above. For the `*.workers.dev` and preview URLs, either turn them off
> (`"workers_dev": false` and `"preview_urls": false` in `wrangler.jsonc`) or use the
> one-click Access option only for those URLs (Worker → **Settings** → **Domains & Routes**).

### 4. Add a site

Open **Sites** in the dashboard (at `/dashboard/sites`). Choose **Add site** and enter the site's domain
and optional display name. Submit the form to see the saved install tag. The code icon in each
row reopens the installation and likes examples. Copy the install tag into the site's `<head>`:

```html
<script defer src="https://stats.example.com/script.js" data-site="example.com"></script>
```

The dialog also provides an optional page-view and likes example. Choose **View stats** in the
site row to open that site's report.

**Sites** also shows each site's last page view and its views in the last 24 hours, and marks a site
that had no views for more than 48 hours. The gear icon opens the site's settings:

- **Name**: the name shown in the dashboard.
- **Public list of popular pages**: off by default. It opens `GET /api/v1/popular` for this site.
- **Remove site**: stops counting and hides the reports. The data stays in the database, and adding
  the domain again brings everything back.

> After removing a site, do not roll back to a version without `migrations/0004_sites.sql`: it does
> not know removed sites and would start counting them again.

The Worker accepts page views for a site only from pages on that domain (with or without
`www.`). Subdomains are separate sites.

### 5. Emails (optional)

Pagepulse can send two kinds of email to one address:

- **Weekly report**, on Monday from 08:00: views, visitors and likes of the last full week (Monday to
  Sunday) for every site, compared with the week before, with the top pages and sources.
- **Traffic spike**: when a site had at least 50 views in the last 24 hours, and at least three times
  its usual day. The usual day is the median of the 28 days before, or of the days since the first view
  when the site is younger. Days without views count as 0. A site needs 14 days of history, and sends at most one such email in 48 hours.

Nothing is sent until you finish these steps. Sending to your own verified address is free on every
Workers plan.

1. In `wrangler.jsonc`, change `vars` to your own values: `REPORT_FROM` (the sender, on a domain in
   your Cloudflare account), `REPORT_TIME_ZONE` (such as `Europe/Berlin`) and `DASHBOARD_URL`. Deploy.
2. Onboard the sender's domain in Cloudflare
   [Email Sending](https://developers.cloudflare.com/email-service/configuration/domains/).
3. Add your own address as a
   [destination address](https://developers.cloudflare.com/email-service/configuration/destination-addresses/)
   and open the link in the email that Cloudflare sends you.
4. Run `npx wrangler secret put REPORT_EMAIL` and enter that address. It is a secret so that it stays
   out of the repository.

The Worker checks once an hour, so the first weekly report arrives within an hour. When an email
cannot be sent, the next hourly run tries again, and Workers Logs shows why. Delete the secret to
stop all emails.

---

## Dashboard

The **Stats** page starts with the selected site's last seven days. Use the period tabs for the
last 24 hours, 7, 30, or 90 days, 12 months, or all time. Recent periods compare with the previous
period of the same length; all time has no previous-period comparison. The **Sites** route lets you
add sites, open their installation examples, and choose **View stats**.

Click the displayed dates or **Custom** to open the calendar. Select a start and end date,
then **Apply**. Choose the same date twice for a single day. The range includes both
endpoints and can span up to 366 local dates.
One date shows hourly traffic. Longer selections show daily traffic. Ongoing reports
compare with the same local time in the preceding period, so today at 3 PM compares
with yesterday through 3 PM. The 12-month view matches the local date and time a year
earlier, capped at the end of February for leap day. Completed periods use full intervals.
The arrows beside the dates move by one period. Presets stay relative to today, while
custom dates stay fixed. **Copy report link** includes the site, period, filters and selected metric.
Recipients still need dashboard access.

Use **Chart notes** to add, edit or remove dated annotations. A marker appears on the first
visible hour of the date, the matching day or the matching month. Focus the chart and use
the arrow keys to read notes, or expand **Notes in this period** for the full list.

Select any chart point, or use the arrow keys and Enter, for the five
leading pages and sources by page views in that interval. Interval details and traffic
quality load on demand using the displayed report’s time window and cutoff. Selecting a page filters the full report.

Hover over or focus a **Top countries** or **Top cities** row to center and zoom the globe.
Drag to rotate it, use **+** and **−** to zoom, and press **Home** to reset while the globe has focus.
City locations are approximate. Pagepulse looks up names locally using [GeoNames](https://www.geonames.org/)
data via `all-the-cities` (capitals and places with at least 15,000 residents). When names repeat within
a country, it uses the largest match. If the city is unavailable, it labels the country center instead.

Use **Find page** or press `/` outside a form field or dialog to search all retained page
views by path or slug. For example, `fix bl` finds `/fixing-blurry-images/`. You can type
words in any order or skip letters, as in `fxng`. Use ↑ and ↓ to navigate, Enter to
select and Escape to dismiss. Choosing a result keeps your dates and other filters. The empty
search shows up to eight recent pages with a **Clear history** action. The search inside
the Pages table still searches just the current ranked rows.

Use **Quality** in **Traffic sources** to compare completion, bounce rate and average scroll
by channel, website or campaign. The report loads on demand and can be sorted or downloaded.
The completion denominator is views with both time and depth. Average scroll includes
reported zeroes. Bounce uses all site views for the identified visitors in each source.
Visitors can appear under multiple sources. Select a tag in **Campaigns** or open **UTM filters**
to match any combination of source, medium and campaign, including tags outside the top ten.
Country, city, device, browser and operating system lists sort by views or name.

Filter a report by choosing a row in **Pages**, **Traffic sources**, **Top countries**,
**Top cities**, **Devices**, **Browsers**, or **Operating systems**. Filters combine across these categories. Active filters appear
as chips above the report; the current site, period, and filters are kept in the URL, so you can
bookmark or share the filtered view. For example:

```text
/dashboard?site=example.com&period=30d&channel=search&device=mobile&browser=Chrome&os=Android
```

**Saved filters** stores named filter combinations in this dashboard browser, scoped to the
signed-in email and site. Applying a set replaces the active filters and keeps the current
dates. Notes and recent pages use the same local scope and stay out of shared links.
Saving them requires browser storage and Web Locks so tabs can coordinate edits.
Anyone with access to the browser profile can inspect local storage. Use **Remove**
to delete a set. Saving is unavailable without an email identity or browser storage.

Hover over, focus or tap a **Change** value in **Pages** or **Traffic sources** to see previous
and current view counts. In **Reading completion**, **Below average** lists pages among the
ten busiest with at least 20 measured views and a completion rate below the filtered report's
rate, compared at the displayed precision. Choose a path to filter the report to that page.

Choose **View data** on a chart or report to open its aggregate rows. **Pages** and **Traffic sources**
open the selected tab with its current search and sort. In searchable tables, **Download CSV** includes
all matching rows across every page in the displayed order. Exports contain only aggregate data.

---

## Integration

### The script tag

Add this to the `<head>` of every page:

```html
<script defer src="https://stats.example.com/script.js" data-site="example.com"></script>
```

It records a page view on load and on single-page-app navigation (`history.pushState` and the
back button), measures how long the page is visible and how far readers scroll, and reads `utm_source`, `utm_medium`,
`utm_campaign`, and `ref` from the URL. It does nothing on `localhost`, `127.0.0.1`, `*.local`
hosts, or in automated browsers.

Add `data-auto="false"` to turn off the automatic page view and call
`cfAnalytics.pageview()` yourself.

The deferred script has a 2 KiB gzip build limit. It uses no cookies, and it stores nothing in the
browser of a normal reader (see [Ignore your own visits](#ignore-your-own-visits)).
A typical visit sends one page view and one engagement update on hide or departure. If the
reader returns to the tab, later updates report only when time or depth increases. There
are no periodic requests. A fast departure before the view response arrives leaves one
in-memory snapshot for that view, which can be sent if the response arrives before teardown.

An external HTTP(S) link activation sends one additional best-effort beacon. The script
uses passive document listeners and never waits for a response before navigation.
It sends the destination hostname without a leading `www.`, plus the owner and repository
for GitHub project links. Other paths, link text, credentials, query strings and fragments
are omitted. Set `data-outbound="false"` on the script to turn off click reporting.

### Ignore your own visits

Open any page of your site once with `?pagepulse=ignore`, for example
`https://example.com/?pagepulse=ignore`. That browser is no longer counted on this site: no page
views, reading time, link clicks or likes. View and like counts still show, and
`cfAnalytics.pageview()` and `like()` resolve with the current counts and `id: null`.
`?pagepulse=count` turns counting on again. The script removes the parameter from the address.
**Sites** → the gear icon has both links.

The choice is one `localStorage` entry on your site, so repeat it in each browser, for `www.` if the
site opens there, and after you clear the site's data. Only these two links store it. Code that calls
the HTTP API itself, such as your own like button, can check
`localStorage.getItem('pagepulse') === 'ignore'`.

### Missing pages

Add `data-missing` to the script tag on your 404 page:

```html
<script defer src="https://stats.example.com/script.js" data-site="example.com" data-auto="false" data-missing></script>
```

A visit to that page is then no page view, and `cfAnalytics` counts nothing there. The dashboard lists the missing address in **Missing
pages**, with the website or the page of yours that linked to it. `data-auto="false"` keeps an older
copy of the script, which browsers can cache for an hour, from counting a page view.

### Page id (slug)

Counters are stored per page id. By default the id comes from the path (`/blog/hello/` →
`blog/hello`, `/` → `index`). It is lowercase, at most 128 characters long, and keeps letters,
digits and `/ _ - . ~ + @ ! $ & ' ( ) * ; =`. Commas and colons are left out, and percent-encoded
characters lose their `%`. To set it yourself:

```html
<meta name="cf-analytics:slug" content="hello">
```

### `window.cfAnalytics`

```js
// The latest page view: resolves { ok, id, views, likes } or null
cfAnalytics.last.then((result) => {
  console.log(result);
});

// Fired after each page view: detail is { slug, views, likes } or null
document.addEventListener('cf-analytics:pageview', (event) => {
  if (event.detail) {
    document.querySelector('#views').textContent = event.detail.views;
  }
});

// Add likes (1 to 10 per call): resolves { ok, views, likes } or null
cfAnalytics.like(1);
cfAnalytics.like(3, { slug: 'other-post', keepalive: true });

// Read counters: resolves { site, slug, views, likes } or null
cfAnalytics.stats();
cfAnalytics.stats('other-post');
```

The promises never reject. They resolve `null` when tracking is off or the request fails.

### Campaigns (UTM tags)

Tag the links you share, for example in a newsletter:

```
https://example.com/blog/hello/?utm_source=newsletter&utm_medium=email&utm_campaign=december
```

A visit with `utm_source` (or `ref`) and no other referring website counts in the
**Campaigns** channel. A tag that is the address of an AI assistant, such as `chatgpt.com`, counts
as **AI assistants**: they add it to links themselves. The tags also appear in the **Campaigns** panel.

### HTTP API (for non-browser use)

Write requests must send an `Origin` header from the site's domain. Bodies are JSON; any
`Content-Type` works.

| Route | Body or query | Response |
| :--- | :--- | :--- |
| `POST /api/v1/views` | `{site, path, slug?, referrer?, utm_source?, utm_medium?, utm_campaign?, ref?}` | `{ok, id, views, likes}` |
| `POST /api/v1/engagement` | `{site, id, engaged_ms, scroll_depth?}` | `204` |
| `POST /api/v1/outbound` | `{site, id, destination}` (hostname or `github.com/owner/repo`) | `204` |
| `POST /api/v1/missing` | `{site, path, referrer?}` (a visit to your 404 page) | `204` |
| `POST /api/v1/likes` | `{site, slug?, path?, count?}` | `{ok, views, likes}` |
| `GET /api/v1/stats` | `?site=&slug=` | `{site, slug, views, likes}` |
| `GET /api/v1/stats/batch` | `?site=&slugs=a,b,c` (max 50) | `{site, stats: {slug: {views, likes}}}` |
| `GET /api/v1/popular` | `?site=&limit=&prefix=` (10 pages by default, max 100) | `{site, pages: [{slug, views, likes}]}` |
| `GET /api/v1/health` | | `{status, time}` |

Percent-encode a `slug` in a query string: a raw `+` there means a space.

`/api/v1/popular` returns the pages with the most views, by the permanent counters, for sites that
switched on the public list; other sites answer `403`. `prefix` keeps only page ids that start with
it, for example `blog/`; a slash at the start does not matter. The list is up to 10 minutes old. Switching it off works at once.

`POST /api/views`, `POST /api/likes`, and `GET /api/stats` are older names for the same
routes. They will be removed once every site uses `/script.js`. `POST /api/v1/event` also
still works, but ad blockers block that name (it looks like other trackers' `/api/event`),
so send browser page views to `/api/v1/views`.

Dashboard API (Cloudflare Access only): `GET /dashboard/api/breakdown?site=&period=&tz=`,
`GET /dashboard/api/live?site=` (visitors in the last 5 minutes, with the breakdown's filters),
`GET /dashboard/api/sites`, `GET /dashboard/api/sites/activity`, `POST`, `PATCH` and `DELETE
/dashboard/api/sites`, `GET /dashboard/api/me`. Periods are
`24h`, `7d`, `30d`, `90d`, `12mo`, `custom` and `all`. Recent periods compare with the period of the same
length before them. `all` returns monthly buckets from the first retained event through the current
month, with no comparison (`previous` totals are zero and `series.previous` is empty).

For a rolling preset, `back=1` selects the preceding complete set of buckets.
Larger nonnegative integers step farther back, bounded by January 1970. The response
includes `back` and `previous_range` (null for all time). Use `quality=channels`,
`quality=referrers` or `quality=campaigns` in place of `bucket` for a fresh aggregate
quality table. The website and campaign rankings return up to 20 and 10 rows respectively.
For either `bucket` or `quality`, pass the report’s `generated_at` as `asOf` to match its cutoff.
Omitting `asOf` uses the current server time.
`GET /dashboard/api/pages?site=&q=&offset=0` searches all retained views for that site.
It accepts up to 256 characters and returns ten matches and a `more` flag. Exact paths
and slugs rank first, followed by literal phrases, all search terms in any order, then
abbreviations (ordered letters or digits in ASCII terms of 3–32 characters). Punctuation
is literal. Each result represents one slug with its best matching path.
Both requests require dashboard access and bypass the report cache.

For `period=custom`, supply `from` and `to` as inclusive `YYYY-MM-DD` dates from 1970 through today.
For any period, passing a current series label as `bucket` returns only the matching view total,
top pages and top sources. Source ranking merges aliases among up to 100 raw referrers. It
includes direct and external traffic unless you filter to internal traffic. Shares use all
matching views. Reload the report if a rolling interval has expired.

Positive filters are `page`, `channel`, `referrer`, `device`, `browser`, `os`, `country`, and `city`.
`page` accepts a page slug, path or URL. Use `slug:` before an exact stored slug to preserve
leading and trailing slashes. `channel` accepts a `SourceGroup`: `direct`, `internal`,
`search`, `social`, `ai`, `campaign` or `other`. `referrer` accepts the grouped display name shown
in the referrers list, including lowercased campaign source strings. `device`, `browser`, and `os`
accept one exact value from the Audience breakdown. `country` accepts an ISO 3166-1 alpha-2 code,
`T1` (the Tor network) or `Unknown`; `city` accepts `<CC>:<city name>` so city names stay scoped to a country.

Negative filters are `excludePage`, `excludeChannel`, `excludeReferrer`, `excludeDevice`,
`excludeBrowser`, `excludeOs`, `excludeCountry`, and `excludeCity`. They exclude the matching value
using the same format as their positive counterpart, except `excludePage` accepts a slug only and
`excludeReferrer` is channel-qualified as `<channel>:<name>`. `excludeCountry` also accepts
`Unknown`; `excludeCity` uses `<CC>:<city name>`. Positive and negative filters can be combined.
Referrer values are grouped across known aliases such as `t.co` and `twitter.com`.
`channel=direct` selects direct traffic. Likes have no source information, so the dashboard hides
them when a channel, referrer or UTM filter is active. `utm_source`, `utm_medium` and
`utm_campaign` accept individual exact matches normalized to lowercase, up to 64 characters.
Campaigns include views with any of the three tags. Outbound clicks carry no tags, so
their counts and exports are unavailable while filtering by UTM.

The `entry_pages` list counts non-internal page-view events that arrived directly or from another
site. It counts events, not unique sessions or visitors. Internal navigation is excluded. Channel
and referrer shares use the same non-internal view base. Page rows include `timed_views` (views
with measured time on page) and `scroll_views` (views with a recorded scroll depth). Averages are
based only on those measured views. Time comparisons require at least ten timed views in each
group, and scroll notes appear after ten measured scroll views. The dashboard marks partial
measurement coverage and mutes unavailable page metrics. Tables can be searched and sorted.
Where comparison data is available, the activity chart can show or hide its previous-period series.

`tz` is the viewer's offset in minutes east of UTC (Jakarta is `420`, range -720 to 840, default
`0`); days, hours and months are counted in that time zone. One offset covers the whole period, so
where clocks change for summer time, older events can sit one hour off in the hour grid and near
midnight on the next or previous day. The report ends at `range.to`, capped at the request time.
`ongoing` indicates whether the final interval was still in progress when the report was generated. The dashboard's
refresh control uses `generated_at` even for historical selections. Cached responses retain their original timestamp until the cache
expires. The breakdown JSON also includes the previous period as a second series (`series.previous`),
a weekday by hour grid (`hours`), a time-on-page histogram (`engagement`), a scroll-depth histogram
(`scroll`), average scroll depth (`avg_scroll_depth` on `summary`, `previous`, and each page), and
short written notes (`insights`).

The breakdown includes `visitor_views` (views with a daily visitor hash), `reading_views`
and `completed_reads` on each row in `pages`, and up to 50 rows each for `journeys`,
`exits`, `outbound` and `missing`. `missing_hits` counts all visits to missing pages; both are empty
while a filter is on. The cards page through five rows at a time. Choose **View data**
to search, sort or export the ranked rows. The headline counts in `reader_totals` cover
all filtered activity before the row limit. These reports expose no visitor identifiers.

---

## Metrics and privacy

- **Visitors**: different people per day. Each page view stores a hash of a random daily salt,
  the site, the IP address, and the browser's user agent. The salt changes every UTC day and
  the old one is deleted, so one person counts once per day, and hashes from different days
  cannot be linked. The IP address itself is never stored. Over a 7-day period, one person
  who visits on 3 days counts as 3 visitors.
- **Page views**: every recorded page load or single-page-app navigation. Bots and link
  prefetches are not recorded.
- **Views per visitor**: page views divided by visitors.
- **Bounce rate**: the share of visitors with exactly one page view. With a page filter: of
  the visitors who opened that page, the share who opened no other page.
- **Avg. time on page**: how long the page was open and visible (the tab in front), averaged
  over the page views that reported it. Capped at 30 minutes per view.
- **Scroll depth**: the farthest percentage down the page (0–100%) a reader reached while the
  page was open, keeping the maximum across flushes. Older rows before `0003_scroll_and_slug_index.sql`
  have no scroll depth.
- **Measurement coverage** shows how many page views reported each metric. Time requires
  a positive duration. A reported zero scroll depth counts as measured. Each distribution
  uses its own measured views as the denominator.
- **Reading completion** estimates how often a page reached at least 90% depth and was
  visible for at least 10 seconds. The denominator includes only views reporting both time
  and depth. A short page can fit on one screen, so this cannot prove someone read it.
- **Journeys** count consecutive views of different pages within 30 minutes for the
  same site and daily visitor hash. Filters select the starting view. Excluding a page
  also hides transitions to it. Multiple tabs and shared networks can blur the sequence.
- **Exit pages** estimate where visits ended after 30 minutes without another site view.
  Views in the last 30 minutes of a report or UTC day lack a complete observation
  window and are omitted. The exit rate divides exits by eligible views of that page
  (`eligible_views`). Views without a daily hash are omitted from both navigation reports.
- **Outbound clicks** count link activations by destination and originating page slug.
  The Worker checks the originating view against the same site and daily visitor hash
  as engagement. Clicks start with the new script and leave public counters unchanged.
- **Likes**: the sum of all likes given. One visitor can add up to 10 likes per page and UTC day.
  More likes are answered with the unchanged totals.
- **Online now**: visitors with a page view in the last 5 minutes. The count is never cached and
  refreshes every minute while the dashboard is visible.
- **Deltas** compare with the period of the same length just before.
- **Public view counter** (`/api/v1/stats`, `cfAnalytics.stats`): counts each visitor once
  per page per day, so reloads do not inflate it.
- The dashboard counts days and hours in your browser's current time zone. Stored times are UTC.

### Limits

- Time on page is lost when the tab stays open past midnight UTC or the visitor's IP address
  changes (for example, from Wi-Fi to mobile data). The engagement update must come from the
  same visitor hash as the page view, and that hash changes in both cases.
- Old salts are deleted on the first request of a new UTC day, not exactly at midnight.
- Workers Logs keep only errors the code logs; no request logs.

### What the v1 upgrade cannot backfill

- Visitors, bounce rate, and views per visitor start on the upgrade day. Older rows have no
  visitor hash.
- v1 stored one row per like request, not its count, so likes before the upgrade count 1 per
  request.
- Time on page and UTM campaigns start on the upgrade day.

---

## Local development

```bash
npm ci                       # install dependencies
npm run db:init:local        # create the local D1 database from schema.sql
npm run dev                  # builds the dashboard, then open http://localhost:8787/dashboard
npm run preview              # build and validate a deployment without publishing it
npm run typecheck
npm run lint
npm run format:check
npm test                     # build dashboard assets, then run Vitest with a real local D1
```

For the optional browser regressions, use a disposable local database initialized as
above. `npm run db:seed:local` **replaces all local data** with synthetic traffic. Run
`npm run dev -- --local --ip 127.0.0.1 --port 8896` and, in a second shell with
Playwright and Chromium available, run `playwright test --config scripts/playwright.config.mjs`.
The tests block service workers and browser requests outside that loopback origin.

`npm run build` bundles the Vue dashboard, styles, and local fonts into ignored `dist/`, then
embeds them in one ignored generated TypeScript manifest. The Worker serves those files only after
the Cloudflare Access check, so static assets and dashboard APIs share the same gate. Wrangler
runs the build before `dev`, `preview`, and `deploy`; the generated manifest is outside its watched
source directories to avoid build loops.

Wrangler simulates Cloudflare Access in development with the `access.dev` block in `wrangler.jsonc`
(signed in as `dev@localhost`). Production ignores that block.

The tracker skips `localhost`. To test it locally, call the HTTP API, or open the site from
another host name.

---

## License

[MIT](./LICENSE) &copy; [Risan Bagja](https://risanb.com)
