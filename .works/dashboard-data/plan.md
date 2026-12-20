# Plan: richer breakdown data and insights for the redesigned dashboard

Status: ready
Worktree: /home/risan/projects/code/cf-analytics-wt-data
Branch: feat/dashboard-data
Report: /home/risan/projects/code/cf-analytics-wt-data/.works/dashboard-data/build-report.md

## Why

The dashboard (`src/dashboard.ts`) is being redesigned on another branch. The new page needs more
from `GET /dashboard/api/breakdown`: per-bucket values for every headline metric, the previous
period as a second series, the viewer's time zone, a weekday × hour grid, a time-on-page
histogram, period-over-period numbers per page, channel and referrer, and short written
"insights". This plan changes only the server side. **Do not touch `src/dashboard.ts`.**

## Scope and rules

- Files: `src/db.ts`, `src/types.ts`, `src/utils.ts`, `src/index.ts`, new `src/insights.ts`,
  tests under `test/`, `README.md` (dashboard API paragraph only).
- Keep every existing field of the breakdown JSON with the same meaning, except where this plan
  changes it. Public routes and ingest do not change.
- Code style (from the owner): braces on all control flow, no one-line `if`; an empty line after a
  block; names explain the code; comment only a non-obvious why. No new dependencies.
- Tests: vitest with `@cloudflare/vitest-plugin` (see `vitest.config.mts`, `test/helpers.ts`).
  Run `npm run typecheck && npm test`. At most 2 test workers (already capped by env).
- Commits: one per step, Conventional Commits. **Never add a `Co-Authored-By` or `Claude-Session`
  trailer.** Stage only the files you changed (no `git add -A`). Do not push.
- SQL: bind user values. The time-zone offset may be interpolated only after it is validated as an
  integer (it is then a number, not user text); binding it is also fine.

## S1. Time zone support (tests first)

- `GET /dashboard/api/breakdown` takes an optional `tz`: minutes east of UTC, as the browser gives
  with `-new Date().getTimezoneOffset()` (Jakarta = `420`). Missing → `0`. Present but not an
  integer in `[-720, 840]` → `400 {"error":"Unknown time zone"}`.
- `periodWindow(period, now, tzOffsetMinutes = 0)` in `src/utils.ts`: compute every boundary in the
  viewer's local frame (shift `now` by the offset, build boundaries with the existing UTC logic,
  shift them back by the offset). So with `tz=420`, the `7d` window ends at local midnight
  tomorrow, the buckets are local days, and bucket labels are local (`YYYY-MM-DD`,
  `YYYY-MM-DD HH:00`, `YYYY-MM`, the same formats as now). Also return `previousBuckets`
  (labels of the previous window, same length as `buckets`).
- SQL bucketing uses the same shift: `strftime(fmt, created_at, '+420 minutes')`.
- Breakdown JSON gains `tz_offset: number`.
- Bump `BREAKDOWN_CACHE_VERSION` to `'v3'`, and put `tz` in `breakdownCacheKey`.
- Tests: an event at `2026-12-20 20:00:00` UTC lands in bucket `2026-12-21` with `tz=420` and in
  `2026-12-20` with `tz=0`; bad `tz` values give 400; the cache key differs by `tz`.

## S2. Series: every metric per bucket, plus the previous period

Replace `series` with:

```ts
export interface SeriesPoint {
  bucket: string;
  visitors: number;
  views: number;
  likes: number;                       // SUM(value) of like events
  bounce_rate: number | null;          // among hashed visitors in that bucket, share with 1 view
  avg_engaged_seconds: number | null;  // AVG(engaged_ms) of views with engaged_ms > 0, in seconds
  views_per_visitor: number | null;    // hashed views / visitors, null when visitors = 0
}

export interface TopSource {
  name: string;        // referrerName(host) for referrer rows; for rows without a referrer, the
                       // channel's label: Direct, Search, Social, AI assistants, Campaigns, Other websites
  channel: SourceGroup;
  views: number;
}

series: {
  granularity: Granularity;
  points: (SeriesPoint & { top_source: TopSource | null })[];  // current window, every bucket
  previous: SeriesPoint[];   // previous window, same length; previous[i] is one window before points[i]
}
```

- Every bucket is present (zeros and nulls for empty buckets), as now.
- `top_source`: the source with the most views in that bucket, excluding `internal`; `null` for a
  bucket with no views. Merge rows that map to the same `name`. Use a window function
  (`ROW_NUMBER() OVER (PARTITION BY bucket ORDER BY views DESC)`) to keep the row count small
  (top 3 raw rows per bucket is enough).
- Per-bucket bounce: group views by (bucket, visitor_hash) where visitor_hash is not null, then
  per bucket `COUNT(*)` visitors and `SUM(n = 1)` bounced.
- Tests: values per bucket for each metric; previous series aligned by index; `top_source` picks
  the biggest source and is `null` for an empty bucket.

## S3. Period-over-period and engagement on the lists

- `pages`: LIMIT 50 (was 10). Each row gains `previous_views` (views of that slug in the previous
  window, 0 if none).
- `channels`: each row gains `visitors`, `avg_engaged_seconds` (same rule as above) and
  `previous_views`. Channels that had views only in the previous window are not listed.
- `referrers`: top 20 (was 10). Each row gains `previous_views` (merged by `referrerName`, 0 if
  none).
- `devices`: each row gains `avg_engaged_seconds`.
- Other lists (`campaigns`, `countries`, `cities`, `browsers`, `operating_systems`) are unchanged.
- Tests for each new field.

## S4. Weekday × hour grid and time-on-page histogram

- `hours: { day: number; hour: number; views: number }[]` — page views in the window grouped by
  local weekday and local hour (same tz shift). `day`: 0 = Monday … 6 = Sunday (convert from
  SQLite `%w`, where 0 = Sunday). Only non-zero cells.
- `engagement: { bins: { label: string; min_seconds: number; max_seconds: number | null; views: number }[]; total: number }`
  — page views with `engaged_ms > 0`, in six fixed bins, always all six, in this order:
  `Under 10s` [0,10), `10–30s` [10,30), `30s–1m` [30,60), `1–3m` [60,180), `3–10m` [180,600),
  `10m+` [600, ∞). `total` = sum of the bins.
- Tests: the Sunday/Monday mapping and the tz shift; bin edges (9.999 s → first bin, 10 s → second).

## S5. Insights (pure module, tests first)

New `src/insights.ts` with a pure function that takes the finished breakdown data (plus the
previous window's top pages, see below) and returns `Insight[]`, at most 5, in the priority
order of the table. One insight per kind. Add `insights: Insight[]` to the breakdown JSON.

```ts
export interface Insight {
  kind: 'peak' | 'new_source' | 'rising_page' | 'ai_assistants' | 'deep_read' | 'channel_shift'
    | 'fading_page' | 'device_gap' | 'channel_gap' | 'top_page_share' | 'quick_exits' | 'best_time';
  tone: 'good' | 'bad' | 'neutral';
  lead: string;   // short opener the page shows in bold, ends with a period
  text: string;   // one or two short sentences
  page?: string;  // a slug: the page links the note to that page's view
}
```

To find fading pages, the breakdown also needs the previous window's top pages (slug, path,
views, LIMIT 20); it is input to the insights only, not a new JSON field.

Writing rules: simple English for second-language readers, short sentences, no idioms, no
exclamation marks, no emoji. Numbers with `toLocaleString('en-US')`. Ratios with one decimal and
"×" (`4.3×`). Shares as whole percents. Durations: `48s`, `2m 10s`. Period words from the period:
`24h` → "previous 24 hours", `7d` → "previous 7 days", `30d` → "previous 30 days", `90d` →
"previous 90 days", `12mo` → "previous 12 months". Dates from bucket labels, in English:
day `Sun, Dec 14`; hour `14:00`; month `December`. Use the page `path` in text, never the slug.
"Views" = page views. Use `summary.visitors` where the rule says visitors, but fall back to views
when `summary.visitors` is 0 (rows from before v2 have no visitor hash).

| # | kind | rule (all thresholds inclusive) | lead / text (examples) | tone |
|---|---|---|---|---|
| 1 | peak | v = visitors per bucket (views if summary.visitors = 0). Peak bucket p; typical = median of the other buckets (zeros count). p ≥ 10 and p ≥ 2 × max(typical, 1). | "Busiest day: Sun, Dec 14." / "86 visitors, 4.3× a typical day. Hacker News sent 62% of the views." (second sentence only when the bucket's top_source has ≥ 30% of its views and is not Direct). Hour: "Busiest hour: 14:00." Month: "Busiest month: December." | good |
| 2 | new_source | previous.views > 0. Referrers with previous_views = 0 and views ≥ 5; take the largest. | "New source: Hacker News." / "It sent 41 views. It sent none in the previous 7 days." | good |
| 3 | rising_page | No page filter. previous.views > 0. Pages with views ≥ 10, views ≥ 2 × previous_views and views − previous_views ≥ 10; take the biggest gain. | "Rising: /posts/x/." / "Views went from 12 to 48." (or "It had no views in the previous 7 days. It has 48 now.") page = slug | good |
| 4 | ai_assistants | Channel `ai` has ≥ 3 views. | "AI assistants send readers." / "14 views (6%) came from AI assistants, most from ChatGPT." (the top `ai` referrer when there is one; add " Up from 4." when previous_views > 0 and lower) | good |
| 5 | deep_read | No page filter. summary.avg_engaged_seconds not null. Pages with ≥ 5 views and avg_engaged_seconds ≥ max(60, 1.5 × site average); take the highest average. | "Read closely: /posts/x/." / "Readers stay 4m 10s on it, 2.6× your average." + " It is only #7 by views." when its rank by views is 4 or lower | good |
| 6 | channel_shift | previous.views ≥ 20 and summary.views ≥ 20. For channels (not internal) with ≥ 10 views now or before: share = views / total views of that window. Biggest absolute share change ≥ 0.10. | "More visits from search." / "Search brought 45% of views, up from 28%." ("Fewer visits from social." / "... down from 40%.") | good if up, neutral if down |
| 7 | fading_page | No page filter. A previous top page with ≥ 20 views whose current views (0 if not listed) ≤ 0.5 × its previous views; take the biggest loss. | "Fading: /posts/x/." / "Views fell from 40 to 12." page = slug | bad |
| 8 | device_gap | Desktop and mobile both have ≥ 10 views and an average. Ratio of the longer to the shorter average ≥ 1.5. | "Mobile readers leave sooner." / "They stay 48s on average. Desktop readers stay 2m 10s." | neutral |
| 9 | channel_gap | Channels (not internal, not direct) with ≥ 10 views and an average. Longest ÷ shortest ≥ 2. | "Search visitors read longest." / "They stay 3m 05s, 2.1× longer than visitors from social (1m 28s)." | neutral |
| 10 | top_page_share | No page filter. ≥ 3 pages listed. The top page has ≥ 40% of summary.views. | "One page brings most views." / "/posts/x/ brought 54% of all views." page = slug | neutral |
| 11 | quick_exits | engagement.total ≥ 20 and the first bin (Under 10s) ≥ 40% of it. | "Quick exits." / "41% of page views ended within 10 seconds." | bad |
| 12 | best_time | Period is not 24h. Sum of `hours` views ≥ 50. Busiest weekday by views; busiest 3-hour window (wrapping past midnight) by views summed over all days. | "Best time to publish." / "Most views come on Tuesdays, between 13:00 and 16:00 (UTC+7)." Write the offset as UTC, UTC+7, UTC+5:30, UTC−3. | neutral |

Channel names in text, lower case inside a sentence and capitalised at the start: search, social,
AI assistants, campaigns, other websites, direct visits.

Tests (`test/insights.test.ts`): for every kind, one input that produces it with the exact
`lead` and `text`, and one just under a threshold that does not. Plus: at most 5, priority order,
page-filter mode skips kinds 3, 5, 7 and 10, and an empty site gives `[]`.

## S6. Wire-up and docs

- Breakdown JSON order of new fields does not matter. Update `Breakdown` in `src/types.ts`.
- Update the existing tests in `test/breakdown.test.ts` for the new shape.
- README: in the "Dashboard API" paragraph, mention `tz` and that the JSON includes the previous
  series, `hours`, `engagement` and `insights`.
- Final gate: `npm run typecheck && npm test` all green. Write `build-report.md` with what was
  built, any deviation and why, and the final test count.
