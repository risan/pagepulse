# cf-analytics v2 — plan

Contract: `brief.md` (same folder). Requirement IDs R1–R10, criteria AC1–AC12.

## Ground rules

- Owner code style (`~/.claude/CLAUDE.md`): braces on every control-flow body, no
  one-line `if`; an empty line after each block; comments only for a non-obvious why.
  Simplest readable code; no abstraction without a second caller.
- Commit messages: Conventional Commits (`feat(...)`, `fix(...)`, `test: ...`, like
  `git log`). **No `Co-Authored-By` and no `Claude-Session` trailers** (repo rule).
- Memory: `vitest` max 2 workers. Check `free -h` before heavy commands.
- Install deps from the lockfile with `npm ci`, then add new dev deps with `npm i -D`.
- Bump `wrangler` to latest 4.x and `@cloudflare/workers-types` to latest (they
  provide `ctx.access` types and the `access.dev` config block). Add `vitest@^4.1`,
  `@cloudflare/vitest-pool-workers@^0.23`. Check their current config API in
  `node_modules/@cloudflare/vitest-pool-workers` README/types (it changed across
  versions) instead of guessing.
- Keep the file layout flat in `src/`: `index.ts` (routing), `db.ts` (SQL),
  `utils.ts` (parsing), `types.ts`, `dashboard.ts` (HTML), new `tracker.ts`
  (script.js source as an exported string), new `auth.ts` only if it stays tiny
  (or inline in `index.ts`).

## Facts the builder needs

- Cloudflare Access sets `ctx.access` (`ExecutionContext.access?: CloudflareAccessContext`
  with `aud` and `getIdentity(): Promise<{email?...} | undefined>`). It is `undefined`
  when Access did not authenticate the request. No JWT validation is needed.
  Local dev: `wrangler.jsonc` → `"access": { "dev": { "aud": "local-dev",
  "identity": { "email": "dev@localhost" } } }` (dev-only block; production ignores it).
- Workers Rate Limiting binding (GA): wrangler `"ratelimits": [{ "name": "EVENT_LIMITER",
  "namespace_id": "1001", "simple": { "limit": 120, "period": 60 } }, { "name":
  "LIKE_LIMITER", "namespace_id": "1002", "simple": { "limit": 30, "period": 60 } }]`;
  `const { success } = await env.EVENT_LIMITER.limit({ key: ip })`. Type `RateLimit`.
- The production DB was created from the current `schema.sql`. Owner will paste the
  upgrade SQL into the D1 Console before deploying. Plain SQL only; no wrangler
  migration tracking.
- `request.cf` gives country/city/region/timezone/colo.

## Design

### Routes

Public (CORS `*`, methods `GET, POST, OPTIONS`, header `Content-Type`):

| Route | Notes |
|---|---|
| `GET /script.js` | tracker; `Content-Type: application/javascript; charset=utf-8`; `Cache-Control: public, max-age=3600` |
| `POST /api/v1/event` | body `{site, path, slug?, referrer?, utm_source?, utm_medium?, utm_campaign?, ref?}` → `{ok, id, views, likes}` |
| `POST /api/v1/engagement` | body `{site, id, engaged_ms}` → `204` |
| `POST /api/v1/likes` | body `{site, slug?, path?, count?}` → `{ok, views, likes}` |
| `GET /api/v1/stats?site&slug` | `{site, slug, views, likes}` |
| `GET /api/v1/stats/batch?site&slugs=a,b` | `{site, stats: {slug: {views, likes}}}`, max 50 |
| `GET /api/v1/health` | unchanged |
| `POST /api/views`, `POST /api/likes`, `GET /api/stats` | legacy aliases (R9); missing `site` → `env.DEFAULT_SITE \|\| 'risanb.com'`; comment says remove after risanb.com moves to `/script.js` |

- Parse every POST body as JSON from `request.text()` whatever the `Content-Type`
  (the tracker sends `text/plain` to skip the CORS preflight; `sendBeacon` sends a
  string). Invalid JSON → 400.
- v1 routes require `site` (400 if missing). Unknown site → 400.
- Ingest (`event`, `engagement`, `likes`, and legacy POSTs): `Origin` header must exist
  and `new URL(origin).hostname` with a leading `www.` removed must equal the site's
  `domain` with a leading `www.` removed. Otherwise 403 `{error: 'Origin not allowed'}`.
- Rate limit before any DB work: `EVENT_LIMITER` for event/engagement, `LIKE_LIMITER`
  for likes, key = `CF-Connecting-IP`. 429 on failure.
- `/api/v1/sites` (public today) is removed.
- Unhandled errors: `console.error(err)`; respond 500 `{error: 'Internal error'}`.

Admin (R1; no CORS headers; `Cache-Control: no-store`):

| Route | Notes |
|---|---|
| `GET /` | 302 → `/dashboard` |
| `GET /dashboard` | HTML shell (the view is chosen by JS from `location.search`) |
| `GET /dashboard/api/me` | `{email}` from `ctx.access.getIdentity()` |
| `GET /dashboard/api/sites` | `{sites: [{id, name, domain, created_at}]}` |
| `POST /dashboard/api/sites` | `{domain, name?}` → 201 `{site}`; id = domain |
| `GET /dashboard/api/breakdown?site&period&page?` | JSON below |

- Every `/dashboard*` route first checks `ctx.access`; undefined → 403 (HTML for
  `/dashboard`, JSON for `/dashboard/api/*`). The HTML 403 page says, in plain words:
  "This dashboard is protected by Cloudflare Access. Create a Zero Trust Access
  application for `<host>/dashboard` (free for up to 50 users). See the README."
- `POST /dashboard/api/sites` (CSRF guard): `Origin` must equal `url.origin`, else 403.
  Domain: lowercase, strip scheme/path/`www.`, must match
  `^(?=.{1,253}$)([a-z0-9](-?[a-z0-9])*\.)+[a-z]{2,63}$` else 400. Duplicate → 409.
  Name defaults to the domain; max 64 chars.
- `period` allowlist: `24h`, `7d`, `30d`, `90d`, `12mo` (also accept legacy `1d` as
  `24h`). Anything else → 400.

### Data model — `schema.sql` (fresh installs) and `migrations/0002_v2.sql` (upgrade)

Final `events` columns: existing ones plus `value INTEGER NOT NULL DEFAULT 1`,
`visitor_hash TEXT`, `engaged_ms INTEGER`, `utm_source TEXT`, `utm_medium TEXT`,
`utm_campaign TEXT`.

Indexes after upgrade: `idx_events_site_time (site, created_at)` (keep),
`idx_events_visitor (visitor_hash, slug)` (new). Drop `idx_events_site_slug`,
`idx_events_site_country`, `idx_events_site_city`, `idx_events_site_source`,
`idx_events_site_path` (`DROP INDEX IF EXISTS`).

New table `salts (day TEXT PRIMARY KEY, salt TEXT NOT NULL)`.

`schema.sql` drops the personal seed rows (`INSERT ... risanb.com / blog.risanb.com`);
sites are added from the dashboard. Copy the *current* `schema.sql` to
`test/fixtures/schema-v1.sql` before changing it (AC9).

Old `like` rows keep `value = 1` (their real counts are lost). Old rows have no
`visitor_hash` — visitor numbers start from the upgrade day. Say so in the README.

### Visitor hash (cookieless, rotates daily)

- `day` = UTC `YYYY-MM-DD`. Module-level cache `{day, salt}`. On a miss:
  `INSERT OR IGNORE INTO salts (day, salt) VALUES (?1, ?2)` (random 16 bytes, hex),
  `SELECT salt FROM salts WHERE day = ?1`, `DELETE FROM salts WHERE day < ?1`
  (one batch). Deleting old salts makes yesterday's hashes impossible to link.
- `visitor_hash` = first 16 hex chars of SHA-256(`salt|site|ip|user-agent`).

### Ingest rules

- `path`: string, must start with `/`, strip `?`/`#` parts, remove control chars,
  max 256. Missing → 400 on `/api/v1/event`.
- `slug`: `body.slug` through `sanitizeSlug`; else derived from `path`: trim `/` both
  ends, empty → `index`, then `sanitizeSlug`.
- Bot or prefetch (existing `isBotOrPrefetch`, add `headless|lighthouse|pingdom|
  uptimerobot|vercel-screenshot|preview`): write nothing; return `{ok: true, id: null,
  views, likes, ignored: 'bot'}` with current counter values.
- Public counter dedup (AC6): before the write, `SELECT 1 FROM events WHERE
  visitor_hash = ?1 AND slug = ?2 AND type = 'view' LIMIT 1`. Then one `db.batch`:
  insert the event (RETURNING id) and upsert `page_stats` with `views + ?inc`
  (`inc` = 1 if first today, else 0), RETURNING views, likes.
- UTM: read `utm_source`, `utm_medium`, `utm_campaign` (and `ref` as a fallback for
  `utm_source`), each trimmed, lowercased, max 64; empty → NULL.
- Source: `classifyReferrer(body.referrer, site.domain)` → `{host, group}`; when the
  group is `direct` and `utm_source` is set → `{host: utm_source, group: 'campaign'}`.
- Likes: `count` clamped 1–10; insert event with `value = count`, `visitor_hash`, and
  `referrer = 'direct'`, `source_group = 'direct'` as today.
- Engagement (AC7): `UPDATE events SET engaged_ms = MAX(COALESCE(engaged_ms, 0), ?1)
  WHERE id = ?2 AND site = ?3 AND visitor_hash = ?4 AND type = 'view'`, `engaged_ms`
  clamped 0–1,800,000. Always 204 (do not reveal whether the row matched).

### Parsers (R3) — `utils.ts`

`parseUserAgent` order:

- device: `/ipad|tablet|playbook|silk/i` or `/android/i && !/mobile/i` → tablet;
  `/mobi|iphone|ipod|android|blackberry|iemobile|opera mini/i` → mobile; else desktop.
- os: `/iphone|ipad|ipod/` → iOS; `/android/` → Android; `/windows nt/` → Windows;
  `/cros/` → ChromeOS; `/macintosh|mac os x/` → macOS; `/linux/` → Linux; else Other.
- browser: `/edg(e|a|ios)?\//` → Edge; `/opr\/|opera/` → Opera; `/samsungbrowser/` →
  Samsung Internet; `/firefox|fxios/` → Firefox; `/chrome|crios|chromium/` → Chrome;
  `/safari/` → Safari; else Other.

`classifyReferrer(raw, domain)` → `{host, group}` where group is
`direct | internal | search | social | ai | campaign | other`:

- empty/invalid → `{host: 'direct', group: 'direct'}` (invalid URL → `{host: 'other',
  group: 'other'}` as today).
- host = lowercase hostname without `www.`. `host === bareDomain` → internal (exact
  match only; subdomains are other sites).
- Otherwise look up an ordered list `{name, group, test(host)}` where a domain entry
  matches `host === d || host.endsWith('.' + d)` and a few entries use an anchored
  regex for country TLDs (`/(^|\.)google\.[a-z.]{2,8}$/`, same for yandex, bing is
  `.com`). Order matters: `gemini.google.com` (ai, Gemini) and `mail.google.com`
  (other, Gmail) before Google search. List:
  - ai: chatgpt.com, chat.openai.com (ChatGPT), perplexity.ai (Perplexity),
    claude.ai (Claude), gemini.google.com (Gemini), copilot.microsoft.com (Copilot)
  - search: google.* (Google), bing.com (Bing), duckduckgo.com (DuckDuckGo),
    search.yahoo.com / yahoo.com (Yahoo), baidu.com (Baidu), yandex.* (Yandex),
    ecosia.org (Ecosia), qwant.com (Qwant), kagi.com (Kagi), search.brave.com (Brave
    Search), startpage.com (Startpage)
  - social: t.co, twitter.com, x.com (X), github.com (GitHub), reddit.com, redd.it
    (Reddit), news.ycombinator.com (Hacker News), lobste.rs (Lobsters), linkedin.com,
    lnkd.in (LinkedIn), facebook.com, fb.me (Facebook), instagram.com (Instagram),
    threads.net (Threads), bsky.app (Bluesky), youtube.com, youtu.be (YouTube),
    dev.to (DEV), medium.com (Medium), mastodon.social or host containing
    `mastodon.` (Mastodon)
  - other: mail.google.com (Gmail)
- Unknown hosts → `{host, group: 'other'}`.
- Export `referrerName(host)` → known name or the host itself; the breakdown uses it
  so old rows (stored as hosts) and new rows group under one name.

### Breakdown JSON (`types.ts`)

```ts
interface Breakdown {
  site: string;
  period: '24h' | '7d' | '30d' | '90d' | '12mo';
  page: string | null;                       // slug filter
  range: { from: string; to: string };       // ISO UTC
  summary: Totals & { views_per_visitor: number | null; pages: number; live_visitors: number };
  previous: Totals;                          // same length window just before `from`
  series: { granularity: 'hour' | 'day' | 'month'; points: { bucket: string; views: number; visitors: number }[] };
  pages: { slug: string; path: string; views: number; visitors: number; avg_engaged_seconds: number | null; likes: number }[];
  channels: { channel: string; views: number }[];   // entries only: source_group <> 'internal'
  referrers: { name: string; channel: string; views: number }[]; // excludes internal/direct; merged by referrerName; top 10
  campaigns: { source: string; medium: string | null; campaign: string | null; views: number }[];
  countries: { code: string; views: number }[];
  cities: { city: string; country: string; views: number }[];
  browsers: { name: string; views: number }[];
  operating_systems: { name: string; views: number }[];
  devices: { name: string; views: number }[];
}
interface Totals { visitors: number; views: number; likes: number; bounce_rate: number | null; avg_engaged_seconds: number | null }
```

- All statements in **one `db.batch`**. Every statement filters `site` and the time
  window; with `page`, also `slug = ?` (bounce rate with a page filter: among visitors
  who viewed that page, the share who viewed only one page that day).
- visitors = `COUNT(DISTINCT visitor_hash)` over `view` rows (NULL ignored).
- bounce_rate = visitors with exactly one view ÷ visitors (null when 0 visitors).
- avg_engaged_seconds = `AVG(engaged_ms) / 1000` over views with `engaged_ms > 0`
  (null when none). likes = `SUM(value)` over `like` rows.
- live_visitors = distinct hashes in the last 5 minutes (site only).
- series buckets: `24h` → hour, `7d/30d/90d` → day, `12mo` → month
  (`strftime('%Y-%m', ...)`). Fill missing buckets with zeros in TS so the chart is
  continuous.
- Lists: views count with `LIMIT 10` (referrers: fetch 50, merge, cut to 10).
  `COALESCE(x, 'Unknown')`.

### Tracker `/script.js` (R6) — `tracker.ts` exports the script as a string

Plain ES2017, no build step, under ~4 KB, wrapped in an IIFE, never throws into the
host page (try/catch around the body).

```html
<script defer src="https://stats.example.com/script.js" data-site="example.com"></script>
```

- `api` = origin of `document.currentScript.src`; `site` = `data-site` (warn and stop
  if missing). `data-auto="false"` turns off the automatic page view.
- Skip everything when `location.hostname` is `localhost`, `127.0.0.1`, `[::1]`, or
  ends with `.local`, or when `navigator.webdriver` is true. (Public API methods then
  resolve `null`.)
- Slug: `<meta name="cf-analytics:slug" content="...">` if present, else omitted (the
  server derives it from the path).
- `pageview()`: POST `/api/v1/event` with `fetch(..., {method: 'POST', keepalive: true,
  headers: {'Content-Type': 'text/plain'}, body: JSON.stringify({...})})`, body
  `{site, path: location.pathname, slug, referrer, utm_*}`. For SPA navigations the
  referrer is the previous URL. Stores the returned `id`; dispatches
  `document` event `cf-analytics:pageview` with `detail = {slug, views, likes}` (or
  `null` on failure). `window.cfAnalytics.last` = the promise of the latest page view.
- Engaged time: count only while `document.visibilityState === 'visible'`. On
  `visibilitychange` to hidden and on `pagehide`, send the cumulative ms with
  `navigator.sendBeacon(api + '/api/v1/engagement', JSON.stringify({site, id,
  engaged_ms}))`. Before an SPA page view, flush the previous page's time.
- SPA: wrap `history.pushState` and listen to `popstate`; new page view only when
  `location.pathname` changed.
- `window.cfAnalytics = { pageview, like(count, opts) /* opts: {slug, keepalive} */,
  stats(slug) /* GET /api/v1/stats */, last }`. `like` and `stats` resolve the JSON or
  `null`, never reject.

### Dashboard (R2, R5) — `dashboard.ts`

- Server HTML contains **no request input**: the shell is static; JS reads `site`,
  `period`, `page`, `view` from `location.search`. One `esc()` helper (`& < > " '`);
  use it on **every** `${}` that lands in an HTML string, or use `textContent`.
- Drop Google Fonts; system stacks (`ui-serif, Georgia, serif`; `system-ui, sans-serif`;
  `ui-monospace, SFMono-Regular, Menlo, monospace`). Keep the palette, dark mode, layout.
- Header: site `<select>` (from `/dashboard/api/sites`; default: first site), period
  tabs `24h 7d 30d 90d 12mo`, a "● N online now" badge (live visitors), signed-in
  email and a "Sign out" link to `/cdn-cgi/access/logout`, a "Sites" link.
- Page filter: clicking a top page sets `?page=<slug>`; a chip "Page: /path ✕" clears it.
- KPI tiles: Visitors, Page views, Views per visitor, Bounce rate, Avg. time on page,
  Likes. Each: big number (tabular numerals), a delta vs the previous window
  (`▲ 12%` / `▼ 8%` / `—` when previous is 0; text plus arrow, never color alone;
  for bounce rate a fall is good), and one plain line of help under the label, e.g.
  - Visitors: "Different people. Counted once per day, without cookies."
  - Bounce rate: "Visitors who left after one page."
  - Avg. time on page: "Time the page was open and visible."
  Format durations as `1m 05s`; percentages with no decimals.
- Chart (dataviz rules): inline SVG line chart, one y-axis (both series are counts),
  2px lines with round joins, a light area fill under Visitors only, recessive grid
  (3–4 horizontal lines, `--rule` color), x labels thinned to fit, y labels with
  `toLocaleString`. Series colors (validated for color-blind separation): Visitors =
  accent (`#c8502e` light / `#e06b47` dark), Page views = blue (`#2f6f9f` light /
  `#5b9bd5` dark). Legend above the chart plus direct labels at the line ends; text in
  ink colors, not series colors. Hover: vertical crosshair, ≥8px dots on both lines,
  tooltip with bucket label + both values; hit area = full column width. Add a
  `<details>` "Show as table" under the chart. Caption: "Times in UTC".
- Panels with share bars (a background bar whose width = share of the panel total,
  value + percent on the right): Top pages (views, visitors, avg time, ♥ likes),
  Channels (friendly labels: Direct, Search, Social, AI assistants, Campaigns, Other
  websites), Referrers, Campaigns (if empty: "Tag links with `?utm_source=newsletter`
  to see them here"), Countries (flag emoji from the code + `Intl.DisplayNames` name),
  Cities, Devices, Browsers, Operating systems.
- Empty state (site has no views in the window and no previous views): the install
  snippet with a Copy button.
- Sites view (`?view=sites`): table of sites, "Add site" form (domain, name), and for
  each site the copyable snippet using `location.origin`, plus the like/stats API
  example. Errors from the API shown inline.
- Loading and error states in plain words; 403 from the API → "Your Access session
  expired. Reload the page to sign in again."

### Config — `wrangler.jsonc`

Keep name, main, D1 binding, database_id. Add `ratelimits` (above), `"observability":
{ "enabled": true }`, `"access": { "dev": {...} }`, and bump `compatibility_date` to
today (`2026-12-20`). Remove `ADMIN_TOKEN` from `types.ts`; keep optional
`DEFAULT_SITE` (legacy routes only).

### README

Rewrite the setup and integration parts:

1. Create D1 + run `schema.sql` (fresh) — or `migrations/0002_v2.sql` (upgrade from v1,
   run once in the D1 Console **before** deploying v2).
2. Deploy (Workers Builds or `npm run deploy`).
3. Protect the dashboard with Cloudflare Access (Zero Trust Free plan, up to 50 users):
   Zero Trust → Access → Applications → Add → Self-hosted → domain `stats.example.com`,
   path `dashboard` → policy Allow, Include Emails = you. Optional: one-click Access for
   the `workers.dev` URL in Worker → Settings → Domains & Routes. Note: the public
   endpoints must stay outside the Access path. Remove any old `ADMIN_TOKEN` secret.
4. Add a site in the dashboard, copy the snippet.
5. Integration: the script tag; the `cf-analytics:slug` meta tag; `window.cfAnalytics`
   (`like`, `stats`, `last`, the `cf-analytics:pageview` event); UTM tagging; the raw
   HTTP API for non-browser use.
6. Metric definitions (what each KPI means, the daily-hash privacy model, what the
   upgrade cannot backfill).
7. Local dev + tests. Keep the D1 vs WAE section (fix its numbers only if wrong).

## Steps

Each Step: tests first (they fail for the stated reason), then code, then Verify.
Verify for every Step: `npm run typecheck && npm test`.

- **S1 — Test harness + parsers** (AC3, AC4, AC12). Bump/add deps, vitest config with
  the workers pool reading `wrangler.jsonc`, D1 set up per test from `schema.sql` or the
  v1 fixture. Unit tests for `parseUserAgent` and `classifyReferrer` / `referrerName`;
  fix the parsers.
- **S2 — Schema + upgrade SQL** (AC9). `test/fixtures/schema-v1.sql`, new `schema.sql`,
  `migrations/0002_v2.sql`. Test: v1 fixture + migration and fresh `schema.sql` give the
  same columns (`PRAGMA table_info`) and index names.
- **S3 — Ingest v2** (AC5, AC6, AC7, AC8, R7, R9). Body parsing, origin check, rate
  limit bindings, visitor hash + salts, dedup counter, likes `value`, engagement route,
  UTM/campaign, path/slug rules, legacy aliases, generic 500. Integration tests through
  the worker's `fetch` with a real D1.
- **S4 — Access auth + admin routes** (AC1, AC11). `ctx.access` gate, `/` redirect,
  `/dashboard/api/me|sites|breakdown` skeleton, add-site with CSRF + validation, remove
  `ADMIN_TOKEN` and `/api/v1/sites`. Tests with a ctx that has / lacks `access`, and with
  the spoofed email header.
- **S5 — Breakdown queries** (R4, AC5, AC6). Single batch, all fields above, previous
  window, page filter, bucket filling. Tests seed events at controlled timestamps and
  check numbers (visitors, bounce, engaged avg, likes sum, deltas, referrer merge,
  channels exclude internal, series continuity).
- **S6 — Tracker script** (AC10, R6). `tracker.ts` + `/script.js` route. Tests: headers,
  parses with `new Function`, contains no `localhost` tracking path by default.
- **S7 — Dashboard UI** (AC2, R5). New `dashboard.ts`. Test: reflected input not in the
  HTML; HTML has the `esc` helper; 403 page without access. Then run `npm run dev`
  (Access dev identity) with seeded local data and look at it in a headless browser
  only if one is available; otherwise say so in the report.
- **S8 — README + config** (R8 docs, R1 docs). Verify: `npm run typecheck && npm test`
  and `npx wrangler deploy --dry-run --outdir /tmp/cfa-dry` (bundles without deploying;
  needs no login — if it does need login, skip and say so).

## Risks

- Auth (R1) — fail closed on any doubt.
- Migration (R8) — `ALTER TABLE ... ADD COLUMN` is not idempotent; the SQL file header
  says "run once".
- Rate-limit binding in Miniflare: if unsupported in tests, inject a fake `RateLimit`
  in the test env; do not drop the binding.

## Tests

`npm test` (vitest, workers pool, ≤2 workers) and `npm run typecheck`.
