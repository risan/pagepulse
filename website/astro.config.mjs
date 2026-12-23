import { execFileSync } from 'node:child_process';
import { defineConfig, fontProviders } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import sitemap from '@astrojs/sitemap';
import { repoDocs } from './src/lib/repo-docs.mjs';
import { GUIDES, guidePath } from './src/lib/site.ts';

const root = new URL('..', import.meta.url);
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
// A copy with only the last commits, as in CI, gives every file the same wrong date.
const datesKnown = git('rev-parse', '--is-shallow-repository') === 'false';

/** Tells search engines when the text of a page last changed. */
function addDate(item) {
  const path = new URL(item.url).pathname;
  const guide = GUIDES.find((one) => guidePath(one) === path);
  const sources = guide
    ? [guide.source, 'website/src/lib/site.ts']
    : ['website/src/pages/index.astro', 'website/src/components', 'website/src/lib'];
  const date = datesKnown && git('log', '-1', '--format=%cI', '--', ...sources);
  return date ? { ...item, lastmod: date } : item;
}

export default defineConfig({
  site: 'https://pagepulse.risanb.com',
  trailingSlash: 'always',
  integrations: [sitemap({ serialize: addDate })],
  markdown: {
    processor: unified({ remarkPlugins: [repoDocs] }),
    shikiConfig: { theme: 'github-light-high-contrast' },
  },
  fonts: [
    {
      provider: fontProviders.fontsource(),
      name: 'Young Serif',
      cssVariable: '--font-title',
      weights: [400],
      styles: ['normal'],
      fallbacks: ['Georgia', 'serif'],
    },
    {
      provider: fontProviders.fontsource(),
      name: 'Figtree',
      cssVariable: '--font-text',
      weights: ['300 900'],
      styles: ['normal'],
      fallbacks: ['system-ui', 'sans-serif'],
    },
    {
      provider: fontProviders.fontsource(),
      name: 'IBM Plex Mono',
      cssVariable: '--font-code',
      weights: [400, 600],
      styles: ['normal'],
      fallbacks: ['monospace'],
    },
  ],
});
