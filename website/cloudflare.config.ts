import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'pagepulse-website',
    compatibilityDate: '2026-12-20',
    workersDev: false,
    domains: ['pagepulse.risanb.com'],
    assets: { htmlHandling: 'force-trailing-slash', notFoundHandling: '404-page' },
  },
});
