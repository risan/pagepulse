import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { configDefaults, defineConfig } from 'vitest/config';

// These files replace a module, so they need a runtime of their own. The other files share one, which halves the time.
const MOCKS_MODULES = ['test/server-errors.test.ts'];

export default defineConfig({
  plugins: [
    cloudflareTest({
      config: true,
      remoteBindings: false,
      miniflare: { r2Buckets: ['BACKUPS'] },
    }),
  ],
  test: {
    maxWorkers: 2,
    projects: [
      { test: { name: 'shared', isolate: false, exclude: [...configDefaults.exclude, ...MOCKS_MODULES] } },
      { test: { name: 'isolated', include: MOCKS_MODULES, sequence: { groupOrder: 1 } } },
    ],
  },
});
