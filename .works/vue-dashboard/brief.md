# Light analytics dashboard

Rebuild the signed-in dashboard as a responsive Vue application. Keep existing report links, tracker behavior, privacy boundaries and site onboarding intact. Retain the repository name pending a separate decision.

## Acceptance criteria

- Use Vue Router, Vite, Tailwind, Oxlint and Oxfmt. Serve the app locally and on Workers through the existing dashboard guard. Bundle fonts, icons and map data locally.
- Pair readable sans text with aligned numbers. Give the header an accessible site picker with a visible checkmark, clear navigation and SVG icons. Omit the picker on Sites.
- Preserve overview metrics, comparison behavior, charts, insights and filters. Offer table dialogs with CSV exports. Place the full-width arrival heatmap above time and scroll distributions.
- Stack searchable, sortable, paginated acquisition grids with compact classic tabs. Separate channels, referring sites and campaigns. Explain campaign attribution in context.
- Show a world map, SVG flags, countries and cities. Do not infer city coordinates. Make the three device charts filter the report and preserve filter isolation in the cache.
- Provide a full-width site grid with external links and per-site installation dialogs with highlighted, copyable code.
- Check responsive layout and interactions with synthetic data. Run automated tests with at most two workers, type checking, lint, formatting, production build and Worker dry run. Review before release.
