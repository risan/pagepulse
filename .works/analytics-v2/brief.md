# cf-analytics v2 — brief

Type: security + feature + migration
Route: bounded-change
Repo: cf-analytics (Cloudflare Worker + D1, TypeScript, no framework)

## Why

Review of v1 (2026-12-20) found:

- Auth trusts the plain `Cf-Access-Authenticated-User-Email` header (spoofable) and
  otherwise needs `ADMIN_TOKEN`, which the owner lost. Owner wants Cloudflare Access only.
- Stored XSS: public ingest stores `path`; the dashboard renders it with `innerHTML`
  unescaped. Reflected XSS: `?site=` and `?period=` are put into the HTML unescaped.
- iPhone UA contains "like Mac OS X", so every iPhone is recorded as macOS.
  FxiOS/EdgiOS are recorded as Safari. Android tablets are recorded as desktop.
- Referrer regexes match substrings: `about.com` → X/Twitter (`t.co`), `dropbox.com` →
  X (`x.com`), `mail.google.com` → search.
- Likes: a request with `count: 5` logs one event; dashboard `COUNT`s events → undercounts.
- `time_series` is computed but never shown. No visitors, bounce rate, time on page,
  campaigns, or period comparison.
- 6 indexes on `events`; only `(site, created_at)` is used → ~7 row writes per view
  on D1's 100k-rows-written/day free tier.
- Integrating a site means hand-writing fetch calls; adding a site means SQL.
- The 9 breakdown queries run one after another (9 round trips).
- 500 responses leak internal error messages.

## Requirements (stable IDs)

- R1 Auth: every admin route (`/dashboard` and `/dashboard/*`) requires `ctx.access`
  (set by Cloudflare Access; `undefined` otherwise). No `ADMIN_TOKEN`, no header trust,
  no JWT code. Missing → 403 HTML/JSON that says how to set up Access. Admin responses:
  no CORS headers, `Cache-Control: no-store`. `/` redirects 302 to `/dashboard`.
- R2 No XSS: the dashboard never puts untrusted text into HTML without escaping.
  The server-rendered HTML contains no request input.
- R3 Correct parsing: fixed UA parser and host-based referrer classifier (see plan).
- R4 New metrics: unique visitors (cookieless daily hash), bounce rate, views per
  visitor, average engaged time, live visitors (last 5 min), UTM campaigns, AI
  referrer channel, period-over-period deltas, likes summed correctly.
- R5 Dashboard: easy to read — KPI cards with deltas and one-line plain-English help,
  a time-series chart, percentage bars, page drill-down filter, empty-state with the
  install snippet, a Sites screen to add a site and copy its snippet.
- R6 Easy integration: `GET /script.js` drop-in tracker (auto page views, SPA
  navigation, engaged time, UTM capture, `window.cfAnalytics` API for likes/stats).
- R7 Abuse limits: Workers Rate Limiting binding replaces the in-memory limiter;
  ingest requires an `Origin` whose host matches the site's domain.
- R8 Storage: drop unused indexes; add columns; `salts` table; a one-time upgrade SQL
  for the existing production DB, plus a full `schema.sql` for fresh installs.
- R9 Backward compatibility: legacy routes `/api/views`, `/api/likes`, `/api/stats`
  keep working (risanb.com still calls them until it is redeployed), including the
  missing-`site` fallback to `env.DEFAULT_SITE || 'risanb.com'` on legacy routes only.
- R10 Tests: vitest + `@cloudflare/vitest-pool-workers` (real D1 in Miniflare).

## Acceptance criteria

- AC1 `GET /dashboard`, `/dashboard/api/breakdown`, `/dashboard/api/sites` → 403 when
  `ctx.access` is undefined, even with a `Cf-Access-Authenticated-User-Email` header;
  → 200 when `ctx.access` is set.
- AC2 `GET /dashboard?site=<script>alert(1)</script>` response body does not contain
  `<script>alert(1)`. Dashboard JS escapes every value it interpolates (an `esc()` used
  on every `${}` inside HTML strings, or DOM `textContent`).
- AC3 UA cases: iPhone Safari → iOS/mobile/Safari; iPad (with "iPad") → iOS/tablet;
  Android phone Chrome → Android/mobile/Chrome; Android tablet (no "Mobile") →
  Android/tablet; FxiOS → Firefox; EdgiOS/EdgA/Edg → Edge; SamsungBrowser → Samsung
  Internet; OPR → Opera; Windows Chrome → Windows/desktop; CrOS → ChromeOS.
- AC4 Referrer cases: `https://about.com/x` → other `about.com`; `https://dropbox.com` →
  other; `https://t.co/abc` → social "X"; `https://www.google.co.id/` → search "Google";
  `https://gemini.google.com/` → ai "Gemini"; `https://chatgpt.com/` → ai "ChatGPT";
  `https://mail.google.com/` → other "Gmail"; same host as site (with/without `www.`) →
  internal; `https://blog.risanb.com` for site `risanb.com` → other (not internal);
  empty → direct; utm_source with no external referrer → campaign.
- AC5 `POST /api/v1/likes {count: 5}` then breakdown → `summary.likes === 5`.
- AC6 Same IP+UA viewing the same slug twice on one day: two `view` events, public
  counter (`page_stats.views`) +1 only; `summary.visitors === 1`, `summary.views === 2`.
- AC7 `POST /api/v1/engagement` with the event id from the view response sets
  `engaged_ms` (capped at 30 min, keeps the max); a different IP/UA cannot change it.
- AC8 Ingest with a missing or non-matching `Origin` → 403; with `https://www.<domain>`
  → accepted.
- AC9 `migrations/0002_v2.sql` applied to the v1 schema (`test/fixtures/schema-v1.sql`,
  a copy of the current `schema.sql`) succeeds, and ingest + breakdown work afterwards.
  `schema.sql` alone gives the same final tables/columns/indexes.
- AC10 `GET /script.js` → 200 `application/javascript`, parses as JS
  (`new Function(body)` does not throw), public CORS, cacheable.
- AC11 `POST /dashboard/api/sites` adds a site; rejects a bad domain (400) and a
  request whose `Origin` is not the dashboard's own origin (403).
- AC12 `npm run typecheck` and `npm test` pass.

## Out of scope

- Data retention / roll-ups, custom events, outbound-link tracking, deleting sites.
- Running SQL on production (owner does it; different Cloudflare account locally).
