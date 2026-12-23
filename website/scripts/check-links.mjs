// Checks the built website: every link to our own pages, files and headings must exist.
import { existsSync, globSync, readFileSync } from 'node:fs';
import path from 'node:path';

const SITE = 'https://pagepulse.risanb.com';
const dist = path.resolve(import.meta.dirname, '../dist');
const fileOf = (pathname) => path.join(dist, pathname.endsWith('/') ? `${pathname}index.html` : pathname);
const bad = [];
let checked = 0;

for (const name of globSync('**/*.html', { cwd: dist })) {
  const html = readFileSync(path.join(dist, name), 'utf8');
  const page = `/${name.replaceAll(path.sep, '/').replace(/index\.html$/, '')}`;
  for (const [, value] of html.matchAll(/\s(?:href|src|poster|property="og:(?:url|image)" content)="([^"]*)"/g)) {
    const isAddress = /^(\/|#|https:\/\/pagepulse\.risanb\.com)/.test(value);
    if (!isAddress) {
      continue;
    }

    const url = new URL(value.replaceAll('&amp;', '&'), SITE + page);
    const target = fileOf(decodeURIComponent(url.pathname));
    const id = decodeURIComponent(url.hash.slice(1));
    checked += 1;
    // The error page has no address of its own.
    if (page === '/404.html' && url.pathname === '/404/') {
      continue;
    }

    if (!existsSync(target) || (id && !readFileSync(target, 'utf8').includes(` id="${id}"`))) {
      bad.push(`${page} -> ${value}`);
    }
  }
}

if (bad.length > 0 || checked === 0) {
  console.error(`Broken links:\n${bad.join('\n')}`);
  process.exit(1);
}

console.log(`${checked} links are fine.`);
