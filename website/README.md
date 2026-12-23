# Website

The website at [pagepulse.risanb.com](https://pagepulse.risanb.com). It is a static [Astro](https://astro.build)
site on its own Cloudflare Worker, separate from the app in the main folder.

```bash
npm ci
npm run dev      # http://localhost:4321
npm run build    # checks types and links, and builds into dist/
npm run deploy
```

- The docs pages come from `../README.md` (from "What you need" to "Guides") and `../docs/*.md`. Change the text
  there. A new guide also needs an entry in `src/lib/site.ts`.
- The recordings and pictures show the real dashboard with made-up data (`npm run db:seed:local`).
