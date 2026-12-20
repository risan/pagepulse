# Breakdown data and insights — build

Status: complete
Contract: plan.md
Branch: feat/dashboard-data in /home/risan/projects/code/cf-analytics-wt-data — base main @ 7495d7f
Builder: Claude Sonnet 5.5 (builder agent)
Tests: `npm run typecheck && npm test` → Test Files 11 passed (11), Tests 206 passed (206) (typecheck clean; baseline was 117)

## Steps
- S1 — ced146d — tz query, local-time windows and buckets, cache v3
- S2 — 44c5ad2 — per-bucket metrics, previous series, top_source
- S3 — 5c32c07 — previous_views and engagement on pages, channels, referrers, devices
- S4 — b00537e — hours grid and engagement histogram
- S5 — 7ea6116 — src/insights.ts, insights in the breakdown JSON (includes the previous top-20 pages query)
- S6 — 04e3836 — README, empty-site test for the new shape

- Extra (lead's request) — see git log (refactor(cache)) — `BREAKDOWN_CACHE_VERSION` and `breakdownCacheKey` moved to `src/cache.ts`; `src/index.ts` exports only `default`

`src/dashboard.ts` is untouched. Nothing was pushed.

## Deviations
- `Insight` interface lives in `src/types.ts` (the `Breakdown` type uses it), not in `src/insights.ts`; `buildInsights`, `InsightData` and `PreviousPage` are exported from `src/insights.ts`.
- Insights wiring (previous top-20 pages query, `insights` field) was done in S5, not S6, so the S5 field exists with its own tests; S6 only holds docs and the empty-site test.
- `parseTzOffset` treats an empty `tz=` as missing (0), like `parsePeriod` does for `period=`.
- `getBreakdown` takes `tzOffsetMinutes` as a sixth argument after `now`; `breakdownCacheKey` takes it as a fifth argument (default 0).
- Per-bucket bounce with a page filter uses the same "visitors who viewed that page" rule as the summary bounce.
- Channel list: previous views come from a join on the current top rows; a channel with views only before is not listed (as the plan says), so `channel_shift` can only see channels that are listed now.
- `channel_shift` for the direct channel is written "More direct visits." / "Fewer direct visits." (the generic "visits from direct visits" reads badly).
- `peak` ratio uses `max(typical, 1)` as the base, matching the threshold; a site with a typical value of 0 shows e.g. "11.0× a typical day".
- Referrer raw rows: current LIMIT raised 50 → 100 (top 20 names after merge); previous raw rows LIMIT 500, to merge `previous_views` by name. A very long tail of previous referrers beyond 500 raw hosts counts as 0.
- `top_source` name rule: rows with group `direct`, a null referrer or the `other` placeholder use the channel label (Direct, Other websites); others use `referrerName`.
- `getBreakdown` statements are now a named object instead of an index list (needed for 20+ queries).
