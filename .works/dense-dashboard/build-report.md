# Compact dashboard build

Status: complete
Contract: brief.md
Branch: feat/dense-dashboard in /home/risan/projects/code/pagepulse/.claude/worktrees/dense — base main @ 6fb63b1

Implemented on feat/dense-dashboard. Replaced Lucide with Heroicons and locally bundled Font Awesome brand icons. Split the audience module from the initial bundle. Added a shared pager and filter controls and updated geographic rankings, the map, and report queries. Each dimension accepts one inclusion or exclusion from the interface. The campaign table remains informational.

The existing database and tracking script are unchanged. No production SQL is needed.
