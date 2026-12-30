import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build, loadEnv } from 'vite';
import cities from 'all-the-cities';
import { buildRelease, publishMaps } from '../web/vendor/ooops/upload-maps.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const distDirectory = join(root, 'dist');
const outputPath = join(root, 'generated', 'dashboard-assets.generated.ts');
const contentTypes = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.ico', 'image/x-icon'],
  ['.jpeg', 'image/jpeg'],
  ['.jpg', 'image/jpeg'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.otf', 'font/otf'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.ttf', 'font/ttf'],
  ['.webp', 'image/webp'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
]);

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      files.push(...(await collectFiles(path)));
    } else if (entry.isFile()) {
      files.push(path);
    }
  }

  return files;
}

// Where the Worker sends its errors, and the address that the dashboard may send to. Off as in web/errors.ts.
const { VITE_OOOPS_ENDPOINT: endpoint, VITE_OOOPS_KEY: key } = loadEnv('production', join(root, 'web'), 'VITE_');
const release = buildRelease();
const errorReports = endpoint && key && release ? { endpoint, key, release } : null;
const errorOrigin = errorReports ? new URL(endpoint).origin : '';

// Before the files are collected, because source maps are not public. An export of Ooops! belongs to one tracker, and
// a copy of Pagepulse can still have the author's. The upload token must never go there.
let wrongTracker = false;
const token = process.env.OOOPS_UPLOAD_TOKEN;
await publishMaps(distDirectory, {
  prefix: '/dashboard/',
  // An export of PagePatrol, which continues Ooops!, looks for its own name. Without a token, only delete the maps.
  env: token ? { ...process.env, PAGEPATROL_UPLOAD_TOKEN: token } : {},
  request: async (url, init) => {
    if (new URL(url).origin !== errorOrigin) {
      wrongTracker = true;
      throw new Error('Wrong tracker');
    }

    return fetch(url, init);
  },
});

if (wrongTracker) {
  console.warn('Warning: web/vendor/ooops belongs to another tracker than VITE_OOOPS_ENDPOINT (see docs/setup.md).');
}

// Keep the embedded Worker small. Reports only identify a city by country and
// name, so prefer the most populous match when multiple cities share a name.
const centers = {};
for (const city of cities.sort((a, b) => b.population - a.population)) {
  if (city.population < 15000 && city.featureCode !== 'PPLC') {
    continue;
  }

  const name = city.name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const key = city.country + ':' + name;
  centers[key] ??= city.loc.coordinates.map((value) => Number(value.toFixed(2)));
}

await writeFile(join(distDirectory, 'assets', 'city-centers.json'), JSON.stringify(centers));

const files = (await collectFiles(distDirectory)).sort();
if (!files.some((path) => relative(distDirectory, path) === 'index.html')) {
  throw new Error('Vite output is missing dist/index.html');
}

// Files copied as they are keep their name between builds; Vite puts a content hash in the others.
const copied = (await collectFiles(join(root, 'web/public'))).map((path) => relative(join(root, 'web/public'), path));
const stableNames = new Set(['index.html', 'assets/city-centers.json', ...copied.map((path) => path.split(sep).join('/'))]);

const assets = [];
for (const path of files) {
  const relativePath = relative(distDirectory, path).split(sep).join('/');
  const extension = extname(path).toLowerCase();
  const contentType = contentTypes.get(extension);

  if (!contentType) {
    throw new Error(`No dashboard asset content type is defined for ${relativePath}`);
  }

  assets.push([
    relativePath === 'index.html' ? '/index.html' : `/${relativePath}`,
    {
      contentType,
      immutable: !stableNames.has(relativePath),
      base64: (await readFile(path)).toString('base64'),
    },
  ]);
}

// Keep the public tracker separate from the dashboard bundle and its dependencies.
const tracker = await build({
  configFile: false,
  logLevel: 'error',
  build: {
    target: 'es2017',
    write: false,
    lib: { entry: join(root, 'src/tracker.js'), formats: ['iife'], name: 'Pagepulse' },
  },
});
const script = tracker[0].output[0].code;
const trackerBytes = gzipSync(script).byteLength;
if (trackerBytes > 2200) {
  throw new Error(`Tracker exceeds the budget of 2200 gzip bytes (${trackerBytes} bytes)`);
}

console.log('Tracker size', script.length, 'bytes,', trackerBytes, 'gzip bytes.');

const moduleSource = `// Generated by scripts/embed-dashboard-assets.mjs; do not edit.\nexport const TRACKER_JS = ${JSON.stringify(script)};\nexport const ERROR_ORIGIN = ${JSON.stringify(errorOrigin)};\nexport const ERROR_REPORTS: { endpoint: string; key: string; release: string } | null = ${JSON.stringify(errorReports)};\nexport const dashboardAssets = new Map<string, { contentType: string; immutable: boolean; base64: string }>(\n${JSON.stringify(assets, null, 2)}\n);\n`;
const gzipBytes = gzipSync(moduleSource).byteLength;
if (gzipBytes >= 3 * 1024 * 1024) {
  throw new Error(`Generated dashboard asset manifest is too large (${gzipBytes} gzip bytes)`);
}

await mkdir(join(root, 'generated'), { recursive: true });
await writeFile(outputPath, moduleSource, 'utf8');
console.log(`Embedded ${assets.length} dashboard files (${gzipBytes} gzip bytes).`);
