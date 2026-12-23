# Website

The website at [pagepulse.risanb.com](https://pagepulse.risanb.com). It is a static [Astro](https://astro.build)
site on its own Cloudflare Worker, separate from the app in the main folder.

Cloudflare publishes it by itself when a change in `website/`, `docs/` or the main `README.md` reaches `main`. The
settings are in the Cloudflare dashboard: the Worker `pagepulse-website` → **Settings** → **Build**. Its build command
first fetches the full git history, because the sitemap takes its dates from there.

Run these commands in the main folder of the repository. `--prefix website` matters: without it, `npm run deploy`
publishes the app.

```bash
npm --prefix website ci
npm --prefix website run dev      # http://localhost:4321
npm --prefix website run build    # checks types, links and dates, and builds into website/dist/
npm --prefix website run deploy   # only to publish by hand
```

- The docs pages come from `README.md` (from "What you need" to "Guides") and `docs/*.md`. Change the text there. A
  new guide also needs an entry in `website/src/lib/site.ts`.
- The dashboard on the home page is a small copy with made-up numbers. They are in `website/src/lib/demo.ts`.
- Pagepulse counts the visits of this website. The script tag is in `website/src/layouts/Page.astro`, and only in
  the built pages, not in `npm run dev`.
