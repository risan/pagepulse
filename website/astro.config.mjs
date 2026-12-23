import { defineConfig, fontProviders } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import sitemap from '@astrojs/sitemap';
import { repoDocs } from './src/lib/repo-docs.mjs';

export default defineConfig({
  site: 'https://pagepulse.risanb.com',
  trailingSlash: 'always',
  integrations: [sitemap()],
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
