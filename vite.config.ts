import { execSync } from 'node:child_process';
import { resolve, sep } from 'node:path';
import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig, type Plugin } from 'vite';

// The Worker serves the dashboard and the tracker itself, so both must be built before the Worker is.
function dashboard(): Plugin {
  const web = resolve('web') + sep;
  const tracker = resolve('src/tracker.js');
  let built = false;

  // Vite sets NODE_ENV to "development" for `cf dev`; without this the child would build Vue's slow version.
  function build() {
    execSync('npm run build:dashboard', { stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production' } });
  }

  return {
    name: 'pagepulse-dashboard',
    buildStart() {
      if (!built) {
        built = true;
        build();
      }
    },
    configureServer(server) {
      server.watcher.on('change', (path) => {
        if (path.startsWith(web) || path === tracker) {
          build();
        }
      });
    },
  };
}

export default defineConfig({
  // The Worker answers /public/<site>; Vite must not look for files there.
  publicDir: false,
  plugins: [dashboard(), cloudflare()],
  environments: { ssr: { build: { sourcemap: false } } },
});
