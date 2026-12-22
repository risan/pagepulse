# Pagepulse handoff

## Checkpoint · 22 Dec 2026

[PR #16](https://github.com/risan/pagepulse/pull/16) shipped the inline calendar and fuzzy page finder. No open issues, PRs or agreed next feature at handoff. Use the [README](README.md#dashboard) for current behavior. Older `.works/` briefs and the local `cf-analytics` handoff are historical.

## Two ideas to discuss with the owner

Both use existing events without adding tracker requests.

1. **Last page view in Sites.** Show a timestamp or “No views yet” to help verify installation. Silence alone cannot distinguish a quiet site from a broken tracker.
2. **Coverage trend beside reading completion.** Show what share of views reported both time and depth. A change in the measured audience can skew completion rates.

## Owner preferences

- Keep tracking cookieless and cheap. Prefer dashboard calculations. Avoid persistent IDs, storage and polling on tracked sites. The 2 KiB gzip budget is a ceiling. Dashboard-only local storage is intentional.
- Refine the compact layout. Broad redesigns and bright orange were rejected. Favor inline controls, muted charts, thin bars and restrained indigo. Check dense synthetic reports at 320–390 px and desktop widths.

## Gotchas from past releases

- The rename preserved `cfAnalytics`, `cf-analytics:*`, the script URL and D1 names for compatibility.
- Production visitor hashes began on 20 Dec 2026. Earlier visitor counts are unrecoverable. Hashes rotate at UTC midnight even on local-time charts.
- Refresh can return cached data. Pin freshness and drill-downs to server `generated_at`. Compare ongoing periods through the same [local clock cutoff](.works/report-depth/brief.md#edge-cases-from-review).
- [Static Assets routing lost `ctx.access`](.works/dashboard-access/build-report.md) and broke sign-in. Keep assets behind the Worker. An Access redirect cannot verify the signed-in UI.
- Use `cf` with `--profile risan`. The default Wrangler login previously targeted another account. Merging to `main` auto-deploys. Check the active version against the merge SHA.
