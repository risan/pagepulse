# Restore dashboard access

Signed-in visitors reach the Worker’s Access setup message. Cloudflare documents that its Static Assets router does not propagate the Access context to the Worker. Remove this routing layer while keeping Vue, all dashboard assets, and the existing Access and audience checks.

## Verification

- Prevent Static Assets routing from being reintroduced while the dashboard uses ctx.access.
- Check guarded HTML, JavaScript, CSS, fonts, SVG, missing paths and API access.
- Verify the clean build, type checks, dashboard tests and Worker size.
- Keep the tracker, D1, Access configuration and public URL intact.
