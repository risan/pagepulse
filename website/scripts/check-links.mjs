// Checks the built website: links to our own pages, files and headings, the Pagepulse script tag, and that no guide
// is missing.
import { existsSync, globSync, readFileSync } from 'node:fs';
import path from 'node:path';

const SITE = 'https://pagepulse.risanb.com';
const TRACKER = '<script defer src="https://patrol.risanb.com/script.js" data-site="pagepulse.risanb.com"';
const dist = path.resolve(import.meta.dirname, '../dist');
const fileOf = (pathname) => path.join(dist, pathname.endsWith('/') ? `${pathname}index.html` : pathname);
const bad = [];
let checked = 0;

for (const name of globSync('**/*.html', { cwd: dist })) {
  const html = readFileSync(path.join(dist, name), 'utf8');
  const page = `/${name.replaceAll(path.sep, '/').replace(/index\.html$/, '')}`;
  const tracker = page === '/404.html' ? `${TRACKER} data-auto="false" data-missing>` : `${TRACKER}>`;
  const scripts = html.match(/<script[^>]*(?:script\.js|data-site|data-missing)[^>]*>/g) ?? [];
  if (scripts.length !== 1 || scripts[0] !== tracker) {
    bad.push(`${page} needs exactly this script tag: ${tracker}`);
  }

  for (const [, value] of html.matchAll(/\s(?:href|src|poster|property="og:(?:url|image)" content)="([^"]*)"/g)) {
    const url = new URL(value.replaceAll('&amp;', '&'), SITE + page);
    if (url.origin !== SITE) {
      continue;
    }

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

// Every guide needs a page, and every page must name its own address to search engines.
const sitemap = readFileSync(path.join(dist, 'sitemap-0.xml'), 'utf8');
const guides = globSync('*.md', { cwd: path.resolve(import.meta.dirname, '../../docs') });
for (const page of ['/', '/docs/', ...guides.map((name) => `/docs/${name.replace('.md', '')}/`)]) {
  if (!existsSync(fileOf(page))) {
    bad.push(`${page} has no page: add the guide to src/lib/site.ts`);
    continue;
  }

  if (!readFileSync(fileOf(page), 'utf8').includes(`<link rel="canonical" href="${SITE}${page}"`)) {
    bad.push(`${page} has a wrong canonical address`);
  }

  if (!sitemap.includes(`<loc>${SITE}${page}</loc><lastmod>`)) {
    bad.push(`${page} is not in the sitemap with a date (this needs the full git history)`);
  }
}

if (!existsSync(fileOf('/404.html'))) {
  bad.push('/404.html is missing');
}

if (bad.length > 0 || checked === 0) {
  console.error(`Problems in the built website:\n${bad.join('\n')}`);
  process.exit(1);
}

console.log(`${checked} links are fine.`);
