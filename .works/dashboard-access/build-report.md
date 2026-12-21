# Dashboard delivery

Status: complete
Contract: brief.md
Branch: fix/dashboard-access in /home/risan/projects/code/cf-analytics/.claude/worktrees/access-repair — base main @ fc61d02

The build embeds Vite output as a generated map with MIME types and base64 file bodies. The dashboard decodes the requested entry after the Worker verifies the Access context and configured audience. No change to D1, Access policies or the tracker.

[Cloudflare documents the Static Assets routing limitation](https://developers.cloudflare.com/workers/configuration/cloudflare-access/#ctxaccess-limitations).
