# Dashboard exploration

Status: complete
Contract: brief.md
Branch: feat/dashboard-exploration in /home/risan/projects/code/cf-analytics/.claude/worktrees/dashboard — base main @ 6f43707

## Implementation

- The Sites header omits absent elements. Dashboard controls preserve page, channel and referrer choices in the URL and clear filters when changing sites.
- Page lists support search and numeric sorting. Entry pages count direct and external views. Phones can reveal extra columns within the table.
- Chart comparisons can be toggled. The All period uses monthly points from the first matching event. Refresh uses the snapshot timestamp and respects the Worker cache.
- Breakdown cache v5 separates filters. Channel attribution accounts for historical rows from six newly recognized domains without changing stored events.
- Engagement rules use measured samples. Peak notes include the leading page. Scroll notes describe measured depth.

## Operational limits

An uncached All request scans the selected site's retained history. A source filter excludes likes because likes store no attribution. No schema, tracker or Access changes are required.
