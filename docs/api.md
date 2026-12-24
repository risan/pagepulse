# HTTP API

The [script tag](./tracking.md) already uses these routes for you. Use the API for your own code: a like
button, view counts at build time, or a list of popular posts.

All addresses start with your own Pagepulse address, such as `https://stats.example.com`. Answers are JSON.

## Read counters

No key is needed. These routes work from a browser, a server, or a build script.

### One page

```bash
curl "https://stats.example.com/api/v1/stats?site=example.com&slug=blog/hello"
```

```json
{ "site": "example.com", "slug": "blog/hello", "views": 1204, "likes": 38 }
```

### Several pages

Up to 50 [page IDs](./tracking.md#page-ids), separated by commas:

```bash
curl "https://stats.example.com/api/v1/stats/batch?site=example.com&slugs=blog/hello,about"
```

```json
{
  "site": "example.com",
  "stats": {
    "blog/hello": { "views": 1204, "likes": 38 },
    "about": { "views": 310, "likes": 2 }
  }
}
```

Percent-encode page IDs with symbols. A raw `+` in an address means a space.

### Popular pages

Switch this on first: **Sites** → the gear icon → **Public list of popular pages**. Other sites answer `403`.

```bash
curl "https://stats.example.com/api/v1/popular?site=example.com&prefix=blog/&limit=5"
```

```json
{ "site": "example.com", "pages": [{ "slug": "blog/hello", "views": 1204, "likes": 38 }] }
```

| Parameter | Meaning |
| :--- | :--- |
| `limit` | How many pages: 10 by default, at most 100 |
| `prefix` | Only page IDs that start with this text |

The list can be 10 minutes old.

## Send data

These routes accept requests only from pages of the site itself: the `Origin` header must match the
site's domain. Browsers add it for you. Send the body as JSON, with any `Content-Type`.

```js
await fetch('https://stats.example.com/api/v1/likes', {
  method: 'POST',
  body: JSON.stringify({ site: 'example.com', slug: 'blog/hello', count: 1 }),
});
```

| Route | Body | Answer |
| :--- | :--- | :--- |
| `POST /api/v1/views` | `site`, `path`, and optional `slug`, `referrer`, `utm_source`, `utm_medium`, `utm_campaign`, `ref` | `{ ok, id, views, likes }` |
| `POST /api/v1/likes` | `site`, `slug` or `path`, and optional `count` (1 to 10) | `{ ok, views, likes }` |
| `POST /api/v1/engagement` | `site`, `id` of the view, `engaged_ms`, and optional `scroll_depth` | `204`, no body |
| `POST /api/v1/outbound` | `site`, `id` of the view, `destination` (hostname or `github.com/owner/repo`) | `204`, no body |
| `POST /api/v1/clicks` | `site`, `id` of the view, `name` (up to 64 characters) | `204`, no body |
| `POST /api/v1/missing` | `site`, `path`, and optional `referrer` | `204`, no body |

### When nothing is counted

Some requests get a normal answer, but change nothing:

- `views` and `missing` from bots, which include `curl`, `wget`, `python-requests`, and every program with
  `compatible;` or `+https://` in its `User-Agent`, except Internet Explorer. A view then answers with `id: null`.
  Likes from such programs do count.
- `engagement`, `outbound`, and `clicks` from another visitor than the view, or on another UTC day. They must come from
  the same IP address and browser as the view with this `id`.
- Likes above 10 per visitor, page, and UTC day.

`engaged_ms` and `scroll_depth` are totals for the view, not additions. The highest value counts.

To test on your computer, add `example.com` in your local dashboard. Then send the headers of a browser:

```bash
curl http://localhost:5173/api/v1/views \
  -H "Origin: https://example.com" -H "User-Agent: Mozilla/5.0 Firefox/140.0" \
  -d '{"site": "example.com", "path": "/hello/"}'
```

## Limits

| Requests | Limit for each IP address |
| :--- | :--- |
| `views`, `engagement`, `outbound`, `missing` together | 120 a minute |
| `clicks` | 120 a minute |
| `likes` | 30 a minute |
| `popular` | 120 a minute |
| The [public statistics page](./setup.md#manage-sites) | 120 a minute |

`stats` and `stats/batch` have no limit. A body can have up to 8 KB.

## Errors

An error has a status code and a body such as `{ "error": "Unknown site" }`.

| Status | Meaning |
| :--- | :--- |
| `400` | Something in the request is missing or wrong |
| `403` | The request comes from another website, or the popular list is off |
| `413` | The body is larger than 8 KB |
| `429` | Too many requests from this IP address in one minute |

## Health check

`GET /api/v1/health` answers `{ status, time }`.

## Older routes

`POST /api/views`, `POST /api/likes`, `GET /api/stats`, and `POST /api/v1/event` still work, but will be
removed. Ad blockers block the last one.

## Dashboard API

The dashboard reads its data from these routes. They need the same Cloudflare Access login as the
dashboard, and can change between versions.

| Route | What it does |
| :--- | :--- |
| `GET /dashboard/api/breakdown` | The full report |
| `GET /dashboard/api/live` | Visitors in the last 5 minutes, with the same filters |
| `GET /dashboard/api/pages?site=example.com&q=hello` | Searches all pages, 10 at a time. `more` tells if there are others; `offset=10` gets them. `q` is needed, up to 256 characters |
| `GET`, `POST`, `PATCH`, `DELETE /dashboard/api/sites` | Lists, adds, changes, and removes sites. Changes work only from the dashboard's own address, with a JSON body: `domain` and optional `name` to add, `id` with any of `name`, `popular`, and `public_stats` (`true` or `false`) to change, and the others stay as they are, `id` and `domain` to remove |
| `GET /dashboard/api/sites/activity` | Last view and views in 24 hours, for each site |
| `GET /dashboard/api/me` | The signed-in person |

### Report parameters

| Parameter | Meaning |
| :--- | :--- |
| `site` | The site's domain, or `all` for all sites together. Page IDs and paths then start with the domain, such as `example.com/blog/hello`. For `page`, put `slug:` before a page ID |
| `period` | `24h`, `7d`, `30d`, `90d`, `12mo`, `custom`, or `all` |
| `from`, `to` | Dates for `custom`, as `YYYY-MM-DD`. Both days are included, up to 366 days, and not after today |
| `back` | Steps back in time: `1` is the period before. Not for `custom` and `all` |
| `tz` | Minutes ahead of UTC, from `-720` to `840`, such as `420` for Jakarta. The default is `0` |
| `bucket` | A label from the chart. Returns only the views, top pages, and top sources of that hour, day, or month |
| `quality` | `channels`, `referrers`, or `campaigns`. Returns the quality table. Not together with `bucket` |
| `asOf` | The `generated_at` of a report, so that `bucket` and `quality` match it. Only with one of these |

### Report filters

| Filter | Value | Leave out with |
| :--- | :--- | :--- |
| `page` | Page ID, path, or URL. `slug:` before an exact page ID | `excludePage` (page ID only) |
| `channel` | `direct`, `internal`, `search`, `social`, `ai`, `campaign`, or `other` | `excludeChannel` |
| `referrer` | The name shown in the list. For direct visits, use `channel=direct` | `excludeReferrer`, as `<channel>:<name>` |
| `device`, `browser`, `os` | The name shown in the list | `excludeDevice`, `excludeBrowser`, `excludeOs` |
| `country` | Two-letter code in capitals, `T1` for the Tor network, or `Unknown` | `excludeCountry` |
| `city` | `<country code>:<city name>` | `excludeCity` |
| `utm_source`, `utm_medium`, `utm_campaign` | The exact tag, in lowercase, up to 64 characters | – |

Filters can be combined. Likes have no source, so they are hidden with a `channel`, `referrer`, or UTM
filter. Link clicks have no campaign tags, so they are hidden with a UTM filter. Missing pages are hidden with
any filter.

### In the answer

- `summary` and `previous`: the main numbers of this period and of the one before.
- `series`: the chart, with `series.previous`. For `all`, there is no comparison.
- `pages`, `entry_pages`, `journeys`, `exits`, `outbound`, `buttons`, `missing`: ranked lists, with at most 50 rows each.
  Websites have at most 20 rows and campaigns 10. `reader_totals` has the full counts for reading, transitions,
  exits, link clicks (`clicks`), and button clicks (`button_clicks`), and `missing_hits` for missing pages
  (`null` while a filter is on).
- `projects`: with `site=all`, every active site with its `views`, `visitors`, and `previous_views`. Otherwise `null`.
- `timed_views` and `scroll_views`: how many views reported a time and a depth. Averages use only those.
- `hours`, `engagement`, `scroll`: views by weekday and hour, by time on page, and by scroll depth.
- `insights`: the short sentences.
- `range.to` is the end of the report, `ongoing` tells if the last part still runs, and `generated_at` is
  when it was made.
