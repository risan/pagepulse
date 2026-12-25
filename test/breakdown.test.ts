import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:test';
import schemaV1 from './fixtures/schema-v1.sql?raw';
import migrationV2 from '../migrations/0002_v2.sql?raw';
import migrationV3 from '../migrations/0003_scroll_and_slug_index.sql?raw';
import migrationSites from '../migrations/0004_sites.sql?raw';
import migrationNotifications from '../migrations/0005_notifications.sql?raw';
import migrationPublicStats from '../migrations/0006_public_stats.sql?raw';
import { getBreakdown, getBucketDetails, getLiveVisitors } from '../src/db';
import { BREAKDOWN_CACHE_VERSION, breakdownCacheKey } from '../src/cache';
import type { Breakdown, BreakdownFilters, BucketDetails, Period } from '../src/types';
import { call, devAccess, resetDb, runSql } from './helpers';

const BASE = 'https://stats.example.com';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

interface Seed {
  ago?: number;
  at?: string;
  type?: 'view' | 'like' | 'outbound' | 'click' | 'missing';
  slug?: string;
  path?: string;
  hash?: string | null;
  value?: number;
  engaged?: number | null;
  scroll?: number | null;
  referrer?: string;
  group?: string;
  utm?: [string | null, string | null, string | null];
  country?: string | null;
  city?: string | null;
  device?: string;
  browser?: string;
  os?: string;
  site?: string;
}

function sqlTime(date: Date): string {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

async function seed(rows: Seed[]): Promise<void> {
  const now = Date.now();
  await env.DB.batch(
    rows.map((row) =>
      env.DB.prepare(
        `INSERT INTO events (site, type, slug, path, referrer, source_group, country, city, browser, os, device,
          visitor_hash, value, engaged_ms, scroll_depth, utm_source, utm_medium, utm_campaign, created_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19)`,
      ).bind(
        row.site ?? 'example.com',
        row.type ?? 'view',
        row.slug ?? 'home',
        row.path ?? `/${row.slug ?? 'home'}/`,
        row.referrer ?? 'direct',
        row.group ?? 'direct',
        row.country === undefined ? 'ID' : row.country,
        row.city === undefined ? null : row.city,
        row.browser ?? 'Chrome',
        row.os ?? 'Windows',
        row.device ?? 'desktop',
        row.hash === undefined ? 'h1' : row.hash,
        row.value ?? 1,
        row.engaged ?? null,
        row.scroll ?? null,
        row.utm?.[0] ?? null,
        row.utm?.[1] ?? null,
        row.utm?.[2] ?? null,
        row.at ?? sqlTime(new Date(now - (row.ago ?? 0))),
      ),
    ),
  );
}

// Each test seeds its own data, so drop any breakdown a previous test left in the cache.
async function purgeCachedBreakdown(query: string): Promise<void> {
  const params = new URLSearchParams(query);
  const key = breakdownCacheKey(
    BASE,
    params.get('site') ?? '',
    (params.get('period') ?? '7d') as Period,
    params.get('page'),
    Number(params.get('tz') ?? 0),
    {
      utm_source: params.get('utm_source'),
      utm_medium: params.get('utm_medium'),
      utm_campaign: params.get('utm_campaign'),
      channel: params.get('channel') as BreakdownFilters['channel'],
      referrer: params.get('referrer'),
      device: params.get('device'),
      browser: params.get('browser'),
      os: params.get('os'),
      country: params.get('country'),
      city: params.get('city'),
      excludePage: params.get('excludePage'),
      excludeChannel: params.get('excludeChannel') as BreakdownFilters['excludeChannel'],
      excludeReferrer: params.get('excludeReferrer'),
      excludeDevice: params.get('excludeDevice'),
      excludeBrowser: params.get('excludeBrowser'),
      excludeOs: params.get('excludeOs'),
      excludeCountry: params.get('excludeCountry'),
      excludeCity: params.get('excludeCity'),
    },
    params.get('period') === 'custom' ? { from: params.get('from') ?? '', to: params.get('to') ?? '' } : undefined,
    Number(params.get('back') ?? 0),
  );
  await caches.default.delete(key);
}

async function breakdown(query: string): Promise<Breakdown> {
  await purgeCachedBreakdown(query);
  const response = await call(new Request(`${BASE}/dashboard/api/breakdown?${query}`), devAccess());
  expect(response.status).toBe(200);
  return response.json<Breakdown>();
}

function post(path: string, body: unknown, ip = '198.51.100.1'): Promise<Response> {
  return call(
    new Request(`${BASE}${path}`, {
      method: 'POST',
      headers: {
        Origin: 'https://example.com',
        'CF-Connecting-IP': ip,
        'User-Agent': 'Mozilla/5.0 Chrome/126',
      },
      body: JSON.stringify(body),
    }),
  );
}

describe('GET /dashboard/api/breakdown', () => {
  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
  });

  it('finds historical pages beyond the ranked grid and respects access, site and literal search', async () => {
    const search = (params: string) => call(new Request(BASE + '/dashboard/api/pages?' + params), devAccess());
    const query = 'site=example.com&q=Story';
    expect((await call(new Request(BASE + '/dashboard/api/pages?' + query))).status).toBe(403);
    expect((await search('site=example.com&q=&offset=5')).status).toBe(400);
    expect((await search(query + '&offset=-1')).status).toBe(400);
    expect((await search('site=missing.com&q=Story')).status).toBe(404);
    const at = '2020-01-01 10:00:00';
    await seed([
      ...Array.from({ length: 52 }, (_, i) => ({ at, slug: 'story-' + String(i).padStart(2, '0') })),
      { at, slug: 'other', path: '/story_%/', site: 'other.com' },
      { at, slug: 'ignored', path: '/story_%/', type: 'outbound' },
      { at, slug: 'last', path: '/story_%/' },
    ]);
    const last = await (await search(query + '&offset=50')).json<{pages: unknown[];more: boolean}>();
    expect(last.pages).toHaveLength(3);
    expect(last.more).toBe(false);
    expect(await (await search('site=example.com&q=_%25')).json()).toEqual({
      pages: [{ slug: 'last', path: '/story_%/' }], more: false,
    });
  });

  it('searches terms in any order, ranks full matches first and returns the best path per slug', async () => {
    const at = '2020-01-01 10:00:00';
    await seed([
      { at, slug: 'fix', path: '/fix/' },
      { at, slug: 'images', path: '/posts/fixing-blurry-images/' },
      { at, slug: 'images', path: '/posts/unrelated/' },
      { at, slug: 'blue', path: '/fix/' },
      { at, slug: 'other', path: '/fixing-blurry/', site: 'other.com' },
      ...Array.from({ length: 4 }, () => ({ at, slug: 'misc', path: '/flying-ix-blur/' })),
    ]);

    async function matches(q: string) {
      const url = BASE + '/dashboard/api/pages?site=example.com&q=' + encodeURIComponent(q);
      const result = await (await call(new Request(url), devAccess())).json<{ pages: { slug: string; path: string }[] }>();
      return result.pages;
    }

    const pages = await matches('FiX   bl');
    expect(pages.map((page) => page.slug)).toEqual(['blue', 'images', 'misc']);
    expect(pages[1].path).toBe('/posts/fixing-blurry-images/');
    expect(await matches('bl fix')).toEqual(pages);
    expect(await matches('fxng blrr')).toEqual([pages[1]]);
    expect(await matches('fix bl missing')).toEqual([]);
    expect((await matches('fix'))[0].slug).toBe('fix');
    expect(await matches('f%x')).toEqual([]);
  });

  it('round trips slash-bearing custom slugs without resolving them as pasted paths', async () => {
    const at = '2020-03-08 12:00:00';
    await seed([
      { at, slug: 'article/', path: '/news/' },
      { at, slug: '/article', path: '/intro/' },
      { at, slug: 'other', path: '/article' },
    ]);
    const query = 'site=example.com&period=custom&from=2020-03-08&to=2020-03-08&page=';
    const url = BASE + '/dashboard/api/pages?site=example.com&q=article';
    const result = await (await call(new Request(url), devAccess())).json<{ pages: { slug: string }[] }>();
    expect(result.pages).toHaveLength(3);
    for (const { slug } of result.pages) {
      const data = await breakdown(query + encodeURIComponent('slug:' + slug));
      expect(data.page).toBe(slug);
      expect(data.summary.views).toBe(1);
    }

    expect((await breakdown(query + '/article')).page).toBe('other');
  });

  it('pins both detail reports to the chart cutoff across hour and date boundaries', async () => {
    await seed([
      { at: '2024-04-13 23:55:00' },
      { at: '2024-04-14 23:05:00' },
      { at: '2024-04-14 23:05:01' },
      { at: '2024-04-15 00:05:00' },
    ]);

    const base = BASE + '/dashboard/api/breakdown?site=example.com&period=24h&';
    const read = (suffix: string) => call(new Request(base + suffix), devAccess());
    const anchor = 'asOf=2024-04-14T23:05:00.000Z';
    const bucket = '&bucket=2024-04-14%2023:00';
    expect(await (await read(anchor + bucket)).json()).toMatchObject({ views: 1 });
    expect(await (await read(anchor + '&quality=channels')).json()).toMatchObject([{ views: 1 }]);
    expect(await (await read(anchor + '&quality=channels&back=1')).json()).toMatchObject([{ views: 1 }]);
    expect((await read(anchor)).status).toBe(400);
    expect((await read('asOf=invalid' + bucket)).status).toBe(400);
    expect((await read('asOf=2999-01-01T00:00:00.000Z&quality=channels')).status).toBe(400);
  });

  it('keeps nullable and delimiter-containing tags distinct in campaign quality', async () => {
    const at = '2024-04-13 22:00:00';
    await seed([
      { at, utm: ['—', 'paid / social', 'launch'] },
      { at, utm: ['—', 'paid', 'social / launch'] },
      { at, utm: [null, 'paid', 'social / launch'] },
    ]);
    const url = BASE + '/dashboard/api/breakdown?site=example.com&period=custom&from=2024-04-13&to=2024-04-13&quality=campaigns';
    const result = await call(new Request(url), devAccess());
    expect(await result.json()).toMatchObject([
      { name: null, medium: 'paid', campaign: 'social / launch' },
      { name: '—', medium: 'paid', campaign: 'social / launch' },
      { name: '—', medium: 'paid / social', campaign: 'launch' },
    ]);
  });

  it('groups quality by source before counting visitors and preserves the site-wide bounce denominator', async () => {
    const at = '2024-04-14 13:10:00';
    await seed([
      { at, hash: 'a', group: 'social', referrer: 't.co', engaged: 10000, scroll: 90 },
      { at, hash: 'a', group: 'social', referrer: 'twitter.com', engaged: 1, scroll: 0 },
      { at, hash: 'b', group: 'social', referrer: 'x.com', scroll: 60 },
      { at, hash: 'b', group: 'internal', slug: 'post' },
      { at, hash: 'c', group: 'social', referrer: 'x.com' },
      { at, hash: null, group: 'social', referrer: 'x.com', engaged: 30000 },
      { at, hash: 'c', site: 'other.com', group: 'social', referrer: 'x.com' },
    ]);
    const base = BASE + '/dashboard/api/breakdown?site=example.com&period=custom&from=2024-04-14&to=2024-04-14&page=home&quality=';
    const read = (group: string) => call(new Request(base + group), devAccess());
    const metrics = { views: 5, visitors: 3, bounced: 1, reading_views: 2, completed_reads: 1, scroll_views: 3, avg_scroll_depth: 50 };
    expect(await (await read('channels')).json()).toEqual([{ name: 'Social', detail: null, ...metrics }]);
    expect(await (await read('referrers')).json()).toEqual([{ name: 'X', detail: 'Social', ...metrics }]);
    expect(await (await read('referrers&excludeChannel=social')).json()).toEqual([]);
    expect((await read('invalid')).status).toBe(400);
    expect((await read('channels&bucket=bogus')).status).toBe(400);
    expect((await call(new Request(base + 'channels'))).status).toBe(403);
  });

  it('filters UTM dimensions independently and together in reports, chart details and source quality', async () => {
    const at = '2024-05-22 09:00:00';
    await seed([
      { at, utm: ['a', 'email', 'hello world'], group: 'campaign' },
      { at, utm: ['b', 'email', 'launch'], group: 'campaign' },
      { at, utm: ['a', 'social', 'launch'], group: 'campaign' },
      { at: '2024-05-21 09:00:00', utm: ['a', 'email', 'hello world'], group: 'campaign' },
      { at, type: 'like' },
      { at, type: 'outbound' },
    ]);
    const query = 'site=example.com&period=custom&from=2024-05-22&to=2024-05-22';
    const read = (suffix: string) => call(new Request(BASE + '/dashboard/api/breakdown?' + query + suffix), devAccess());
    const tags = '&utm_source=A&utm_medium=email&utm_campaign=hello+world';
    const report = await (await read(tags)).json<Breakdown>();
    expect(report.summary).toMatchObject({ views: 1, likes: 0, bounce_rate: 0 });
    expect(report.previous.views).toBe(1);
    expect(report.pages[0].previous_views).toBe(1);
    expect(report.outbound).toEqual([]);
    for (const tag of ['utm_medium=email','utm_source=a','utm_campaign=launch']) {
      expect((await (await read('&' + tag)).json<Breakdown>()).summary.views).toBe(2);
    }

    expect(await (await read(tags + '&quality=campaigns')).json()).toMatchObject([
      { name: 'a', medium: 'email', campaign: 'hello world', views: 1, reading_views: 0, avg_scroll_depth: null },
    ]);
    expect(await (await read(tags + '&bucket=2024-05-22%2009:00')).json()).toMatchObject({ views: 1 });
    expect((await read('&utm_campaign=' + 'a'.repeat(65))).status).toBe(400);
  });

  it('includes partial tags with no source, and rejects invalid tags and steps', async () => {
    await seed([
      { at: '2024-05-22 09:00:00', utm: [null, 'mail', null] },
      { at: '2024-05-21 09:00:00', utm: [null, 'mail', null] },
      { at: '2024-05-22 09:15:00', utm: [null, null, 'release'] },
    ]);
    const root = BASE + '/dashboard/api/breakdown?site=example.com&';
    const read = (suffix: string) => call(new Request(root + suffix), devAccess());
    const range = 'period=custom&from=2024-05-22&to=2024-05-22';
    const report = await (await read(range + '&utm_medium=mail')).json<Breakdown>();
    expect(report.campaigns).toEqual([{ source:null, medium:'mail', campaign:null, views:1,previous_views:1 }]);
    expect(await (await read(range + '&quality=campaigns&utm_campaign=release')).json()).toMatchObject([
      {name: null, medium: null, campaign: 'release', views: 1},
    ]);
    for (const invalid of ['utm_medium=bad%00tag','period=24h&back=-2','period=12mo&back=9999',range+'&back=1','period=all&back=2']) {
      expect((await read(invalid)).status).toBe(400);
    }
  });

  it('includes the current second and excludes future views from live visitors, comparisons and search', async () => {
    const now = new Date('2026-02-28T11:10:00Z');
    await seed([
      { at: '2026-02-28 11:10:00', hash:'a'},
      { at: '2026-02-21 11:10:00', hash:'a'},
      { at: '2026-02-21 11:10:01', hash:'b'},
      { at: '2099-02-28 11:10:01', hash:'b',slug:'future'},
    ]);
    const report = await getBreakdown(env.DB, 'example.com','7d',null,now);
    expect(report.summary).toMatchObject({views:1});
    expect(await getLiveVisitors(env.DB, 'example.com', {}, null, now)).toBe(1);
    expect(report.previous.views).toBe(1);
    const response = await call(new Request(BASE + '/dashboard/api/pages?site=example.com&q=future'), devAccess());
    expect(await response.json()).toEqual({pages:[],more:false});
  });

  it('aligns earlier metrics, chart and ranked comparisons to the local clock', async () => {
    const now = new Date('2026-12-20T09:30:00Z');
    await seed([
      { at: '2026-12-20 09:29:59' },
      { at: '2026-12-20 09:31:00' },
      { at: '2026-12-19 09:29:59' },
      { at: '2026-12-19 09:30:01' },
      { at: '2026-12-19 10:45:00' },
    ]);
    const report = await getBreakdown(env.DB,'example.com','custom',null,now,330,{}, {from:'2026-12-20',to:'2026-12-20'});
    expect(report.summary.views).toBe(1);
    expect(report.previous.views).toBe(1);
    expect(report.series.previous).toHaveLength(16);
    expect(report.series.previous[14].views).toBe(1);
    expect(report.pages[0].previous_views).toBe(1);
    expect(report.channels[0].previous_views).toBe(1);
    const historical = await getBreakdown(env.DB,'example.com','24h',null,now,330,{},undefined,1);
    expect(historical.ongoing).toBe(false);
    expect(historical.range.to).toBe('2026-12-19T10:30:00.000Z');
    expect(historical.summary.views).toBe(2);
  });

  it('uses half-open custom windows for page lookup, previous counts and chart details', async () => {
    await seed([
      { at: '2024-02-27 18:30:00', slug: 'article' },
      { at: '2024-02-28 18:30:00', slug: 'article' },
      { at: '2024-02-28 18:31:00', slug: 'article', referrer: 'www.google.com', group: 'search' },
      { at: '2024-02-28 18:33:00', slug: 'excluded', group: 'search' },
      { at: '2024-02-28 18:40:00', slug: 'article', device: 'mobile' },
      { at: '2024-02-28 18:45:00', slug: 'article', type: 'like', value: 3 },
      { at: '2024-02-28 19:30:00', slug: 'other', path: '/posts/story/' },
      { at: '2024-02-29 18:30:00', slug: 'next' },
    ]);
    const query = 'site=example.com&period=custom&from=2024-02-29&to=2024-02-29&tz=330&excludePage=excluded&device=desktop';
    const get = (suffix: string) => call(new Request(`${BASE}/dashboard/api/breakdown?${query}${suffix}`), devAccess());
    const report = await (await get('')).json<Breakdown>();
    expect(report.summary.views).toBe(3);
    expect(report.previous.views).toBe(1);
    expect(report.range.to).toBe('2024-02-29T18:30:00.000Z');
    expect(Date.parse(report.generated_at)).toBeGreaterThan(Date.parse(report.range.to));
    expect(report.series.points[0].views).toBe(2);
    const bucket = '&bucket=2024-02-29%2000:00';
    const detail = await (await get(bucket)).json();
    expect(detail).toMatchObject({
      pages: [{slug:'article', path:'/article/', views:2}],
      sources: expect.arrayContaining([expect.objectContaining({name:'Google',views:1}),expect.objectContaining({name:'Direct',views:1})]),
    });
    const path = '&page=/posts/story/';
    expect(await (await get(path)).json()).toMatchObject({ page: 'other', summary: { views: 1 } });
    expect(await (await get(path + bucket)).json()).toMatchObject({ pages: [], sources: [] });
    expect(await (await get(path + '&bucket=2024-02-29%2001:00')).json()).toMatchObject({
      pages: [{ slug: 'other', views: 1 }],
    });
    expect(await (await get(bucket+'&channel=search')).json()).toMatchObject({pages:[{slug:'article',views:1}]});
    expect((await get('&bucket=2024-02-28%2000:00')).status).toBe(400);
    expect((await get('&bucket=2024-02-29')).status).toBe(400);
    expect((await get('&bucket=')).status).toBe(400);
    expect((await call(new Request(`${BASE}/dashboard/api/breakdown?${query}${bucket}`))).status).toBe(403);
  });

  it('distinguishes a completed day from today at exactly local midnight', async () => {
    const midnight = new Date('2024-03-01T17:00:00Z');
    const report = (day: string) => getBreakdown(env.DB, 'example.com', 'custom', null, midnight, 420, {}, {
      from: day, to: day,
    });
    const yesterday = await report('2024-03-01');
    expect(yesterday.range.to).toBe(yesterday.generated_at);
    expect(yesterday.ongoing).toBe(false);
    expect((await report('2024-03-02')).ongoing).toBe(true);
  });

  it('does not invent exits at historical local midnight, even when the UTC day continues', async () => {
    await seed([
      { at: '2024-03-01 16:20:00', slug: 'early', hash: 'a' },
      { at: '2024-03-01 16:30:00', slug: 'edge', hash: 'b' },
      { at: '2024-03-01 16:59:00', slug: 'late', hash: 'c' },
      { at: '2024-03-01 17:01:00', slug: 'continued', hash: 'c' },
    ]);
    const report = await breakdown('site=example.com&period=custom&from=2024-03-01&to=2024-03-01&tz=420');
    expect(report.summary.views).toBe(3);
    expect(report.exits).toEqual([{ path: '/early/', exits: 1, eligible_views: 1 }]);
  });

  it('groups source aliases before ranking and uses all views for detail shares', async () => {
    await seed([
      { at: '2024-02-20 11:01:00', slug: 'one', referrer: 'google.com', group: 'search' },
      { at: '2024-02-20 12:01:00', slug: 'two', referrer: 'google.co.uk', group: 'search' },
      { at: '2024-02-20 12:02:00', slug: 'three', referrer: 'example.com', group: 'internal' },
      { at: '2024-02-21 00:00:00', slug: 'tomorrow' },
      ...Array.from({ length: 5 }, (_, index) => ({ at: '2024-02-20 14:01:00', slug: 'another' + index })),
    ]);
    const url = BASE + '/dashboard/api/breakdown?site=example.com&period=custom&from=2024-02-19&to=2024-02-21&bucket=2024-02-20';
    const report = await (await call(new Request(url), devAccess())).json<BucketDetails>();
    expect(report.pages).toHaveLength(5);
    expect(report.views).toBe(8);
    expect(report.sources).toEqual([
      { name: 'Direct', channel: 'direct', views: 5 },
      { name: 'Google', channel: 'search', views: 2 },
    ]);
    const internal = await call(new Request(url + '&channel=internal'), devAccess());
    expect(await internal.json()).toMatchObject({ views: 1, sources: [{ channel: 'internal', views: 1 }] });
  });

  it('rejects incomplete, invalid, excessively long, reversed or future date ranges', async () => {
    for (const dates of ['','from=2024-01-01','from=2024-02-30&to=2024-03-01','from=2024-01-01&to=2023-12-31',
      'from=2024-01-01&to=2025-01-01','from=2999-01-01&to=2999-01-01','from=2024-1-1&to=2024-01-02']) {
      const response = await call(new Request(`${BASE}/dashboard/api/breakdown?site=example.com&period=custom&${dates}`), devAccess());
      expect(response.status, dates).toBe(400);
    }
  });

  it('uses only views with both time and depth to estimate reading completion', async () => {
    await seed([
      { engaged: 10_000, scroll: 90 },
      { engaged: 9_999, scroll: 100 },
      { engaged: 60_000, scroll: 89 },
      { engaged: 20_000 },
      { scroll: 100 },
      { engaged: 0, scroll: 100 },
      { hash: null },
    ]);
    const report = await breakdown('site=example.com&period=7d');
    expect(report.pages[0]).toMatchObject({
      views: 7, timed_views: 4, scroll_views: 5, reading_views: 3, completed_reads: 1,
    });
    expect(report.visitor_views).toBe(6);
    expect(report.reader_totals).toMatchObject({ reading_views: 3, completed_reads: 1 });
    expect(report.engagement.total).toBe(4);
    expect(report.scroll.total).toBe(5);
  });

  it('sequences all site views before filtering, with no phantom exits, skipped steps or cross-day journeys', async () => {
    const now = new Date('2026-12-20T12:00:00Z');
    await seed([
      { at: '2026-12-19 23:50:00', slug: 'yesterday' },
      { at: '2026-12-20 00:01:00', slug: 'first' },
      { at: '2026-12-20 10:00:00', slug: 'article', group: 'search' },
      { at: '2026-12-20 10:00:00', slug: 'article', group: 'search' },
      { at: '2026-12-20 10:00:01', slug: 'other', site: 'other.com' },
      { at: '2026-12-20 10:00:02', slug: 'legacy', hash: null },
      { at: '2026-12-20 10:00:03', slug: 'unrelated', type: 'like' },
      { at: '2026-12-20 10:10:00', slug: 'middle', group: 'internal' },
      { at: '2026-12-20 10:40:00', slug: 'last', group: 'search' },
      { at: '2026-12-20 11:10:01', slug: 'alone', hash: 'b' },
      { at: '2026-12-20 11:30:01', slug: 'recent' },
    ]);
    const report = (page: string | null, filters: BreakdownFilters = {}) =>
      getBreakdown(env.DB, 'example.com', '7d', page, now, 0, filters);
    const all = await report(null);
    expect(all.journeys).toEqual([
      { path: '/article/', next_path: '/middle/', transitions: 1 },
      { path: '/middle/', next_path: '/last/', transitions: 1 },
    ]);
    expect(all.reader_totals).toMatchObject({ transitions: 2, exits: 3 });
    expect(all.exits).toEqual([
      { path: '/alone/', exits: 1, eligible_views: 1 },
      { path: '/first/', exits: 1, eligible_views: 1 },
      { path: '/last/', exits: 1, eligible_views: 1 },
    ]);
    const filtered = await report('article', { channel: 'search' });
    expect(filtered.journeys).toEqual([all.journeys[0]]);
    expect(filtered.exits).toEqual([]);
    const excluded = await report(null, { excludePage: 'middle' });
    expect(excluded.journeys).toEqual([]);
    expect(excluded.exits).toEqual(all.exits);
  });

  it('lists missing pages in every period, also without a view, and never as views', async () => {
    const post = (referrer?: string, path = '/gone/') =>
      call(
        new Request(`${BASE}/api/v1/missing`, {
          method: 'POST',
          headers: { Origin: 'https://example.com', 'User-Agent': 'Mozilla/5.0 Chrome/126' },
          body: JSON.stringify({ site: 'example.com', path, referrer }),
        })
      );
    await post('https://example.com/blog/a/');
    await post('https://example.com/blog/a/');
    await post('https://t.co/x');
    await post(undefined, '/wp-login.php');

    const report = await breakdown('site=example.com&period=7d');
    expect(report.missing).toEqual([
      { path: '/gone/', source: '/blog/a/', hits: 2 },
      { path: '/gone/', source: 'X', hits: 1 },
      { path: '/wp-login.php', source: null, hits: 1 },
    ]);
    expect(report.missing_hits).toBe(4);
    expect(report.summary).toMatchObject({ views: 0, visitors: 0, pages: 0 });
    expect([report.pages, report.referrers, report.channels, report.hours]).toEqual([[], [], [], []]);

    for (const filter of ['page=missing', 'device=mobile', 'channel=social']) {
      expect(await breakdown(`site=example.com&period=7d&${filter}`), filter).toMatchObject({
        missing: [],
        missing_hits: null,
        summary: { views: 0 },
      });
    }
  });

  it('joins the hosts of one website before it cuts the list, and keeps own pages as they are', async () => {
    const at = new Date(Date.now() - 60_000).toISOString().slice(0, 19).replace('T', ' ');
    const hit = (path: string, referrer: string, group = 'social') => ({
      at,
      type: 'missing' as const,
      slug: 'missing',
      path,
      referrer,
      group,
    });
    await seed([
      ...Array.from({ length: 600 }, (_, i) => hit(`/a${String(i).padStart(3, '0')}/`, 't.co')),
      hit('/z/', 't.co'),
      hit('/z/', 'x.com'),
      hit('/y/', '/docs.github.com', 'internal'),
      hit('/y/', '/docs.github.com', 'internal'),
      hit('/y/', '/docs.github.com', 'internal'),
      hit('/y/', 'direct', 'direct'),
      hit('/y/', 'other', 'other'),
    ]);
    const report = await breakdown('site=example.com&period=7d');
    expect(report.missing.slice(0, 3)).toEqual([
      { path: '/y/', source: '/docs.github.com', hits: 3 },
      { path: '/y/', source: null, hits: 2 },
      { path: '/z/', source: 'X', hits: 2 },
    ]);
    expect(report.missing).toHaveLength(50);
    expect(report.missing_hits).toBe(607);
  });

  it('counts outbound clicks by originating page and source without changing other analytics', async () => {
    const site = 'example.com';
    const view = await post('/api/v1/views', { site, path: '/post/', referrer: 'https://google.com/' });
    const { id } = await view.json<{ id: number }>();
    const original = await breakdown('site=example.com&period=7d');
    for (const destination of ['github.com/risan/demo', 'github.com/risan/demo', 'docs.example']) {
      expect((await post('/api/v1/outbound', { site, id, destination })).status).toBe(204);
    }

    const report = await breakdown('site=example.com&period=7d');
    expect(report.reader_totals.clicks).toBe(3);
    expect(report.outbound).toEqual([
      { slug: 'post', destination: 'github.com/risan/demo', clicks: 2 },
      { slug: 'post', destination: 'docs.example', clicks: 1 },
    ]);
    expect(report.summary).toEqual(original.summary);
    expect(report.pages).toEqual(original.pages);
    expect(report.series).toEqual(original.series);
    expect((await breakdown('site=example.com&period=7d&page=post&channel=search')).outbound).toEqual(report.outbound);
    expect((await breakdown('site=example.com&period=7d&excludePage=post')).outbound).toEqual([]);
    expect((await breakdown('site=example.com&period=7d&channel=direct')).outbound).toEqual([]);
  });

  it('counts button clicks and the people behind them, with every filter and nothing else changed', async () => {
    const site = 'example.com';
    const open = async (path: string, ip: string, extra = {}) =>
      (await (await post('/api/v1/views', { site, path, ...extra }, ip)).json<{ id: number }>()).id;
    const click = (id: number, ip: string, name: string) => post('/api/v1/clicks', { site, id, name }, ip);
    const first = await open('/pricing/', '192.0.2.1', { utm_source: 'newsletter', utm_medium: 'email' });
    const second = await open('/', '192.0.2.2');
    const original = await breakdown('site=example.com&period=7d');
    await click(first, '192.0.2.1', 'Sign up');
    await click(first, '192.0.2.1', 'Sign up');
    await click(second, '192.0.2.2', 'Sign up');
    await click(second, '192.0.2.2', 'Download');

    const report = await breakdown('site=example.com&period=7d');
    expect(report.buttons).toEqual([
      { name: 'Sign up', clicks: 3, visitors: 2 },
      { name: 'Download', clicks: 1, visitors: 1 },
    ]);
    expect(report.reader_totals).toEqual({ ...original.reader_totals, button_clicks: 4 });
    for (const part of ['summary', 'pages', 'series', 'outbound', 'campaigns', 'referrers', 'journeys', 'missing'] as const) {
      expect(report[part]).toEqual(original[part]);
    }

    const signUps = [{ name: 'Sign up', clicks: 2, visitors: 1 }];
    for (const filter of ['page=pricing', 'utm_source=newsletter', 'utm_medium=email', 'channel=campaign', 'excludePage=index']) {
      expect((await breakdown('site=example.com&period=7d&' + filter)).buttons).toEqual(signUps);
    }

    // The click has all the details of its view.
    const { results } = await env.DB.prepare(
      `SELECT DISTINCT referrer, source_group, country, city, browser, os, device, visitor_hash, utm_source, utm_medium,
        utm_campaign, slug FROM events WHERE slug = 'pricing'`,
    ).all();
    expect(results).toHaveLength(1);
  });

  it('puts a click into the report of its page view, and counts names beyond the list', async () => {
    const site = 'example.com';
    const { id } = await (await post('/api/v1/views', { site, path: '/' })).json<{ id: number }>();
    await env.DB.prepare("UPDATE events SET created_at = datetime('now', '-2 days')").run();
    await post('/api/v1/clicks', { site, id, name: 'Sign up' });
    expect((await breakdown('site=example.com&period=24h')).buttons).toEqual([]);
    expect((await breakdown('site=example.com&period=7d')).buttons).toEqual([{ name: 'Sign up', clicks: 1, visitors: 1 }]);

    await seed(Array.from({ length: 55 }, (_, index) => ({ type: 'click' as const, path: 'Button ' + index, ago: HOUR })));
    const report = await breakdown('site=example.com&period=24h');
    expect(report.buttons).toHaveLength(50);
    expect(report.reader_totals.button_clicks).toBe(55);
  });

  it('counts reader activity across the filtered window before limiting each ranked list', async () => {
    const now = new Date('2026-12-20T12:00:00Z');
    for (let batch = 0; batch < 3; batch += 1) {
      const events: Seed[] = [];
      for (let i = batch * 17; i < (batch + 1) * 17; i += 1) {
        const view = { slug: 'page-' + i, hash: 'visitor-' + i, at: '2026-12-20 10:00:00', engaged: 12000, scroll: 95 };
        events.push(view, { ...view, type: 'outbound' }, { ...view, slug: 'next-' + i, at: '2026-12-20 10:01:00' });
      }

      await seed(events);
    }

    await seed([{ country: 'DE', at: '2026-12-20 10:00:00', engaged: 12000, scroll: 100 }]);
    const data = await getBreakdown(env.DB, 'example.com', '7d', null, now, 0, { country: 'ID' });
    for (const rows of [data.pages, data.journeys, data.exits, data.outbound]) {
      expect(rows).toHaveLength(50);
    }

    expect(data.reader_totals).toEqual({ reading_views: 102, completed_reads: 102, transitions: 51, exits: 51, clicks: 51, button_clicks: 0 });
  });

  it('excludes recent views and incomplete UTC windows from both sides of the exit rate', async () => {
    await seed([
      { at: '2026-12-19 23:30:00', hash: 'a' },
      { at: '2026-12-20 11:30:01', hash: 'b' },
      { at: '2026-12-20 11:30:00', hash: 'c' },
      { at: '2026-12-20 11:29:00', hash: 'd' },
      { at: '2026-12-20 11:31:00', hash: 'd', slug: 'next' },
    ]);
    const report = await getBreakdown(env.DB, 'example.com', '7d', 'home', new Date('2026-12-20T12:00:00Z'));
    expect(report.exits).toEqual([{ path: '/home/', exits: 1, eligible_views: 2 }]);
    expect(report.reader_totals).toMatchObject({ transitions: 1, exits: 1 });
  });

  it('returns zeros, nulls, and a continuous empty series for a new site', async () => {
    const data = await breakdown('site=example.com&period=7d');

    expect(data.reader_totals).toEqual({ reading_views: 0, completed_reads: 0, transitions: 0, exits: 0, clicks: 0, button_clicks: 0 });
    expect(data.site).toBe('example.com');
    expect(data.period).toBe('7d');
    expect(data.page).toBeNull();
    expect(data.summary).toEqual({
      visitors: 0,
      views: 0,
      likes: 0,
      bounce_rate: null,
      avg_engaged_seconds: null,
      avg_scroll_depth: null,
      views_per_visitor: null,
      external_views: 0,
      pages: 0,
    });
    expect(data.previous).toEqual({
      visitors: 0,
      views: 0,
      likes: 0,
      bounce_rate: null,
      avg_engaged_seconds: null,
      avg_scroll_depth: null,
      views_per_visitor: null,
      external_views: 0,
    });
    expect(data.series.granularity).toBe('day');
    expect(data.series.points).toHaveLength(7);
    expect(data.series.points.every((p) => p.views === 0 && p.visitors === 0 && p.top_source === null)).toBe(true);
    expect(data.series.previous).toHaveLength(7);
    expect(data.tz_offset).toBe(0);
    expect(data.hours).toEqual([]);
    expect(data.engagement.total).toBe(0);
    expect(data.engagement.bins).toHaveLength(6);
    expect(data.scroll.total).toBe(0);
    expect(data.scroll.bins).toHaveLength(4);
    expect(data.insights).toEqual([]);
    expect(new Date(data.range.from).getTime()).toBeLessThan(new Date(data.range.to).getTime());
    for (const list of [
      data.pages,
      data.entry_pages,
      data.channels,
      data.referrers,
      data.campaigns,
      data.countries,
      data.cities,
      data.browsers,
      data.operating_systems,
      data.devices,
    ]) {
      expect(list).toEqual([]);
    }
  });

  it('computes visitors, views, bounce rate, engaged time, likes and live visitors', async () => {
    await seed([
      { ago: 2 * HOUR, hash: 'a', slug: 'home', engaged: 30_000 },
      { ago: 2 * HOUR, hash: 'a', slug: 'post', engaged: 0 },
      { ago: 3 * HOUR, hash: 'b', slug: 'home', engaged: 10_000 },
      { ago: 1 * MINUTE, hash: 'c', slug: 'post' },
      { ago: 10 * MINUTE, hash: 'd', slug: 'post' },
      { ago: 4 * HOUR, hash: null, slug: 'post' },
      { ago: 1 * HOUR, type: 'like', slug: 'post', value: 5 },
      { ago: 1 * HOUR, type: 'like', slug: 'post', value: 2 },
      { ago: 1 * HOUR, site: 'other.com', hash: 'z' },
    ]);

    const { summary } = await breakdown('site=example.com&period=7d');

    expect(summary.visitors).toBe(4);
    expect(summary.views).toBe(6);
    expect(summary.likes).toBe(7);
    expect(summary.bounce_rate).toBeCloseTo(3 / 4);
    expect(summary.avg_engaged_seconds).toBeCloseTo(20);
    // The row without a visitor hash (pre-upgrade data) counts as a view, not in views per visitor.
    expect(summary.views_per_visitor).toBeCloseTo(5 / 4);
    expect(summary.pages).toBe(2);
    expect(await getLiveVisitors(env.DB, 'example.com', {})).toBe(1);
  });

  it('compares with the same-length window just before', async () => {
    await seed([
      { ago: 1 * DAY, hash: 'a' },
      { ago: 9 * DAY, hash: 'p1' },
      { ago: 9 * DAY, hash: 'p1', slug: 'post', engaged: 4000 },
      { ago: 10 * DAY, hash: 'p2' },
      { ago: 10 * DAY, hash: null },
      { ago: 10 * DAY, type: 'like', value: 3 },
      { ago: 20 * DAY, hash: 'too-old' },
    ]);

    const { summary, previous } = await breakdown('site=example.com&period=7d');

    expect(summary.views).toBe(1);
    expect(previous).toEqual({
      visitors: 2,
      views: 4,
      likes: 3,
      bounce_rate: 0.5,
      avg_engaged_seconds: 4,
      avg_scroll_depth: null,
      views_per_visitor: 1.5,
      external_views: 4,
    });
  });

  it('filters by page, with bounce rate among that page’s visitors', async () => {
    await seed([
      { ago: HOUR, hash: 'a', slug: 'post', engaged: 6000 },
      { ago: HOUR, hash: 'a', slug: 'home' },
      { ago: HOUR, hash: 'b', slug: 'post' },
      { ago: HOUR, hash: 'c', slug: 'home' },
      { ago: HOUR, type: 'like', slug: 'post', value: 4 },
      { ago: HOUR, type: 'like', slug: 'home', value: 9 },
    ]);

    const data = await breakdown('site=example.com&period=24h&page=post');

    expect(data.page).toBe('post');
    expect(data.summary).toMatchObject({
      visitors: 2,
      views: 2,
      likes: 4,
      bounce_rate: 0.5,
      avg_engaged_seconds: 6,
      pages: 1,
    });
    expect(data.pages.map((p) => p.slug)).toEqual(['post']);
    expect(data.pages[0]).toMatchObject({ path: '/post/', views: 2, visitors: 2, avg_engaged_seconds: 6, likes: 4 });
  });

  it('normalizes pasted page paths and URLs to the matching slug', async () => {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO events (site, type, slug, path, referrer, source_group, country, browser, os, device, visitor_hash, value, created_at)
        VALUES ('example.com', 'view', 'sqlite-is-enough', '/posts/sqlite-is-enough/', 'direct', 'direct', 'ID', 'Chrome', 'Windows', 'desktop', 'h1', 1, ?1)`,
      ).bind(sqlTime(new Date(Date.now() - HOUR))),
      env.DB.prepare(
        `INSERT INTO events (site, type, slug, path, referrer, source_group, country, browser, os, device, visitor_hash, value, created_at)
        VALUES ('example.com', 'view', 'blog/hello', '/blog/hello/', 'direct', 'direct', 'ID', 'Chrome', 'Windows', 'desktop', 'h2', 1, ?1)`,
      ).bind(sqlTime(new Date(Date.now() - HOUR))),
      env.DB.prepare(
        `INSERT INTO events (site, type, slug, path, referrer, source_group, country, browser, os, device, visitor_hash, value, created_at)
        VALUES ('example.com', 'view', 'home', '/', 'direct', 'direct', 'ID', 'Chrome', 'Windows', 'desktop', 'h3', 1, ?1)`,
      ).bind(sqlTime(new Date(Date.now() - HOUR))),
    ]);

    const custom = await breakdown(
      'site=example.com&period=24h&page=' + encodeURIComponent('/posts/sqlite-is-enough/'),
    );
    expect(custom.page).toBe('sqlite-is-enough');
    expect(custom.summary.views).toBe(1);

    const noSlash = await breakdown(
      'site=example.com&period=24h&page=' + encodeURIComponent('/posts/sqlite-is-enough'),
    );
    expect(noSlash.page).toBe('sqlite-is-enough');
    expect(noSlash.summary.views).toBe(1);

    const defaultSlug = await breakdown('site=example.com&period=24h&page=' + encodeURIComponent('/blog/hello/'));
    expect(defaultSlug.page).toBe('blog/hello');
    expect(defaultSlug.summary.views).toBe(1);

    const fullUrl = await breakdown(
      'site=example.com&period=24h&page=' + encodeURIComponent('https://example.com/posts/sqlite-is-enough/?utm=1#top'),
    );
    expect(fullUrl.page).toBe('sqlite-is-enough');
    expect(fullUrl.summary.views).toBe(1);

    const root = await breakdown('site=example.com&period=24h&page=' + encodeURIComponent('/'));
    expect(root.page).toBe('home');
    expect(root.summary.views).toBe(1);

    const missing = await breakdown('site=example.com&period=24h&page=' + encodeURIComponent('/posts/missing/'));
    expect(missing.page).toBe('posts/missing');
    expect(missing.summary.views).toBe(0);
  });

  it('lists top pages with visitors, engaged time and likes', async () => {
    await seed([
      { ago: HOUR, hash: 'a', slug: 'home' },
      { ago: HOUR, hash: 'b', slug: 'home' },
      { ago: HOUR, hash: 'b', slug: 'home' },
      { ago: HOUR, hash: 'a', slug: 'post', engaged: 2000 },
      { ago: HOUR, type: 'like', slug: 'post', value: 3 },
    ]);

    const { pages } = await breakdown('site=example.com&period=24h');

    expect(pages).toEqual([
      {
        slug: 'home',
        path: '/home/',
        views: 3,
        visitors: 2,
        timed_views: 0,
        avg_engaged_seconds: null,
        reading_views: 0,
        completed_reads: 0,
        scroll_views: 0,
        avg_scroll_depth: null,
        likes: 0,
        previous_views: 0,
      },
      {
        slug: 'post',
        path: '/post/',
        views: 1,
        visitors: 1,
        timed_views: 1,
        avg_engaged_seconds: 2,
        reading_views: 0,
        completed_reads: 0,
        scroll_views: 0,
        avg_scroll_depth: null,
        likes: 3,
        previous_views: 0,
      },
    ]);
  });

  it('merges referrers by name and keeps internal traffic out of channels', async () => {
    await seed([
      { ago: HOUR, referrer: 't.co', group: 'social' },
      { ago: HOUR, referrer: 'twitter.com', group: 'social' },
      { ago: HOUR, referrer: 'x.com', group: 'social' },
      { ago: HOUR, referrer: 'google.com', group: 'search' },
      { ago: HOUR, referrer: 'google.co.id', group: 'search' },
      { ago: HOUR, referrer: 'chatgpt.com', group: 'ai' },
      { ago: HOUR, referrer: 'internal', group: 'internal' },
      { ago: HOUR, referrer: 'internal', group: 'internal' },
      { ago: HOUR, referrer: 'direct', group: 'direct' },
      { ago: HOUR, referrer: 'newsletter', group: 'campaign', utm: ['newsletter', 'email', 'launch'] },
      { ago: HOUR, referrer: 'google.com', group: 'search', utm: ['ads', null, null] },
      { ago: 26 * HOUR, utm: ['ads', null, null] },
      { ago: 26 * HOUR, utm: ['ads', 'email', null] },
    ]);

    const data = await breakdown('site=example.com&period=24h');

    expect(data.referrers).toEqual([
      { name: 'Google', channel: 'search', views: 3, previous_views: 0 },
      { name: 'X', channel: 'social', views: 3, previous_views: 0 },
      { name: 'ChatGPT', channel: 'ai', views: 1, previous_views: 0 },
      { name: 'newsletter', channel: 'campaign', views: 1, previous_views: 0 },
    ]);
    expect(data.channels.map(({ channel, views }) => ({ channel, views }))).toEqual([
      { channel: 'search', views: 3 },
      { channel: 'social', views: 3 },
      { channel: 'ai', views: 1 },
      { channel: 'campaign', views: 1 },
      { channel: 'direct', views: 1 },
    ]);
    expect(data.campaigns).toEqual([
      { source: 'ads', medium: null, campaign: null, views: 1, previous_views: 1 },
      { source: 'newsletter', medium: 'email', campaign: 'launch', views: 1, previous_views: 0 },
    ]);
  });

  it('fills every bucket so the chart is continuous', async () => {
    await seed([
      { ago: 0, hash: 'a' },
      { ago: 0, hash: 'b' },
      { ago: 0, hash: 'b' },
      { ago: 3 * DAY, hash: 'c' },
    ]);

    const week = await breakdown('site=example.com&period=7d');
    const points = week.series.points;
    expect(points).toHaveLength(7);
    expect(points[6]).toMatchObject({ bucket: new Date().toISOString().slice(0, 10), views: 3, visitors: 2 });
    expect(points[3]).toMatchObject({
      bucket: new Date(Date.now() - 3 * DAY).toISOString().slice(0, 10),
      views: 1,
      visitors: 1,
    });
    expect(points.reduce((sum, p) => sum + p.views, 0)).toBe(4);

    const day = await breakdown('site=example.com&period=24h');
    expect(day.series.granularity).toBe('hour');
    expect(day.series.points).toHaveLength(24);
    expect(day.series.points[23].views).toBe(3);

    expect((await breakdown('site=example.com&period=30d')).series.points).toHaveLength(30);
    expect((await breakdown('site=example.com&period=90d')).series.points).toHaveLength(90);

    const year = await breakdown('site=example.com&period=12mo');
    expect(year.series.granularity).toBe('month');
    expect(year.series.points).toHaveLength(12);
    expect(year.series.points[11].bucket).toBe(new Date().toISOString().slice(0, 7));
    expect(year.series.points.reduce((sum, p) => sum + p.views, 0)).toBe(4);
  });

  it('groups countries, devices, browsers and systems', async () => {
    await seed([
      { ago: HOUR, country: 'ID' },
      { ago: HOUR, country: 'ID' },
      { ago: HOUR, country: null },
    ]);

    const data = await breakdown('site=example.com&period=24h');
    expect(data.countries).toEqual([
      { code: 'ID', views: 2 },
      { code: 'Unknown', views: 1 },
    ]);
    expect(data.browsers).toEqual([{ name: 'Chrome', views: 3 }]);
    expect(data.operating_systems).toEqual([{ name: 'Windows', views: 3 }]);
    expect(data.devices).toEqual([{ name: 'desktop', views: 3, timed_views: 0, avg_engaged_seconds: null }]);
  });

  it('sums like counts and counts visitors once (AC5, AC6)', async () => {
    await post('/api/v1/likes', { site: 'example.com', slug: 'post', count: 5 });
    await post('/api/v1/views', { site: 'example.com', path: '/post/' });
    await post('/api/v1/views', { site: 'example.com', path: '/post/' });

    const { summary } = await breakdown('site=example.com&period=24h');
    expect(summary.likes).toBe(5);
    expect(summary.visitors).toBe(1);
    expect(summary.views).toBe(2);
  });
});

describe('a report over all sites', () => {
  const api = (path: string) => call(new Request(`${BASE}/dashboard/api/${path}`), devAccess());

  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 20, 12) });
    await resetDb();
    await env.DB.prepare(
      `INSERT INTO sites (id, name, domain, removed_at) VALUES ('a.com', 'A', 'a.com', NULL), ('b.com', 'B', 'b.com', NULL),
        ('gone.com', 'Gone', 'gone.com', '2026-01-01 00:00:00')`,
    ).run();
    // The ID and the domain of a site can differ, and a row added by hand can have "www." and capitals.
    await env.DB.prepare("UPDATE sites SET domain = 'www.New-B.com' WHERE id = 'b.com'").run();
    await seed([
      { site: 'a.com', slug: 'index', path: '/', hash: 'a1', ago: 3 * MINUTE, referrer: 't.co', group: 'social' },
      { site: 'a.com', slug: 'about', path: '/about/', hash: 'a1', ago: 2 * MINUTE, referrer: 'internal', group: 'internal' },
      { site: 'b.com', slug: 'index', path: '/', hash: 'b1', ago: MINUTE, device: 'mobile' },
      { site: 'b.com', slug: 'index', path: '/', hash: 'b2', ago: MINUTE },
      { site: 'b.com', slug: 'index', type: 'like', path: '/', hash: 'b2', value: 3, ago: MINUTE },
      { site: 'b.com', slug: 'index', type: 'click', path: 'Buy', hash: 'b2', ago: MINUTE },
      { site: 'b.com', slug: 'index', type: 'outbound', path: 'github.com/a/b', hash: null, ago: MINUTE },
      { site: 'a.com', slug: 'missing', type: 'missing', path: '/old/', hash: null, referrer: '/about/', group: 'internal', ago: MINUTE },
      { site: 'b.com', slug: 'missing', type: 'missing', path: '/old/', hash: null, referrer: 't.co', group: 'social', ago: MINUTE },
      { site: 'gone.com', slug: 'index', path: '/', hash: 'g1', ago: MINUTE },
    ]);
  });

  it('adds the sites up, keeps equal pages apart and leaves removed sites out', async () => {
    const report = await breakdown('site=all&period=7d');
    expect(report.site).toBe('all');
    expect(report.summary).toMatchObject({ views: 4, visitors: 3, likes: 3, pages: 3 });
    expect(report.pages.map(({ slug, path, views }) => [slug, path, views])).toEqual([
      ['new-b.com/index', 'new-b.com/', 2],
      ['a.com/about', 'a.com/about/', 1],
      ['a.com/index', 'a.com/', 1],
    ]);
    expect(report.journeys).toMatchObject([{ path: 'a.com/', next_path: 'a.com/about/', transitions: 1 }]);
    expect(report.buttons).toMatchObject([{ name: 'Buy', clicks: 1 }]);
    expect(report.outbound).toMatchObject([{ slug: 'new-b.com/index', destination: 'github.com/a/b' }]);
    expect(report.missing).toEqual([
      { path: 'a.com/old/', source: 'a.com/about/', hits: 1 },
      { path: 'new-b.com/old/', source: 'X', hits: 1 },
    ]);
    expect(await (await api('live?site=all')).json()).toEqual({ live: 3 });
  });

  it('lists every active site with its own numbers', async () => {
    const day = 24 * 60 * MINUTE;
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('quiet.com', 'Quiet', 'quiet.com')").run();
    await seed([
      { site: 'a.com', slug: 'index', path: '/', hash: 'a3', ago: 9 * day },
      { site: 'quiet.com', slug: 'index', path: '/', hash: 'q1', ago: 9 * day },
      { site: 'quiet.com', slug: 'index', path: '/', hash: 'q2', ago: 10 * day },
    ]);
    const projects = async (query: string) => (await breakdown(query)).projects;

    expect(await projects('site=all&period=7d')).toEqual([
      { id: 'a.com', name: 'A', domain: 'a.com', views: 2, visitors: 1, previous_views: 1 },
      { id: 'b.com', name: 'B', domain: 'www.New-B.com', views: 2, visitors: 2, previous_views: 0 },
      { id: 'quiet.com', name: 'Quiet', domain: 'quiet.com', views: 0, visitors: 0, previous_views: 2 },
    ]);
    expect(await projects('site=all&period=7d&device=mobile')).toMatchObject([
      { id: 'b.com', views: 1, visitors: 1 },
      { id: 'a.com', views: 0, previous_views: 0 },
      { id: 'quiet.com', views: 0, previous_views: 0 },
    ]);
    expect(await projects('site=all&period=7d&page=a.com/index')).toMatchObject([
      { id: 'a.com', views: 1, previous_views: 1 },
      { id: 'quiet.com', views: 0 },
      { id: 'b.com', views: 0 },
    ]);
    expect(await projects('site=a.com&period=7d')).toBeNull();
  });

  it('filters by a page of one site, by ID or by address, and by other values', async () => {
    for (const page of ['new-b.com/index', 'new-b.com/', 'slug:new-b.com/index', 'https://www.new-b.com/']) {
      const report = await breakdown(`site=all&period=7d&page=${encodeURIComponent(page)}`);
      expect(report.page, page).toBe('new-b.com/index');
      expect(report.summary, page).toMatchObject({ views: 2, visitors: 2 });
    }

    await seed([
      { site: 'a.com', slug: 'hello', path: '/blog/about/', hash: 'a2' },
      { site: 'a.com', slug: 'blog/about', path: '/elsewhere/', hash: 'a3' },
    ]);
    expect((await breakdown('site=all&period=7d&page=a.com/blog/about/')).page).toBe('a.com/hello');
    expect((await breakdown('site=all&period=7d&page=slug:a.com/blog/about')).page).toBe('a.com/blog/about');
    expect((await breakdown('site=all%20&period=7d&page=a.com/about')).page).toBe('a.com/about');
    await env.DB.prepare("DELETE FROM events WHERE visitor_hash IN ('a2', 'a3')").run();

    expect((await breakdown('site=all&period=7d&page=index')).summary.views).toBe(0);
    expect((await breakdown('site=all&period=7d&excludePage=new-b.com/index')).summary.views).toBe(2);
    expect((await breakdown('site=all&period=7d&device=mobile')).summary.views).toBe(1);
  });

  it('works in the page search, chart details and source quality', async () => {
    const search = await (await api('pages?site=all&q=new-b')).json();
    expect(search).toEqual({ pages: [{ slug: 'new-b.com/index', path: 'new-b.com/' }], more: false });

    const { series, generated_at } = await breakdown('site=all&period=24h');
    const bucket = series.points.filter((point) => point.views > 0).at(-1)!.bucket;
    const details = await (
      await api(`breakdown?site=all&period=24h&bucket=${encodeURIComponent(bucket)}&asOf=${generated_at}`)
    ).json<BucketDetails>();
    expect(details.pages[0]).toMatchObject({ slug: 'new-b.com/index', path: 'new-b.com/' });

    const quality = await (await api(`breakdown?site=all&period=7d&quality=channels&asOf=${generated_at}`)).json();
    expect(quality).toMatchObject([{ name: 'Direct', views: 2 }, { name: 'Social', views: 1 }]);
  });

  it('makes a new report when the list of sites changes', async () => {
    const views = async () => (await (await api('breakdown?site=all&period=30d')).json<Breakdown>()).summary.views;
    expect(await views()).toBe(4);
    await env.DB.prepare("UPDATE sites SET removed_at = datetime('now') WHERE id = 'a.com'").run();
    expect(await views()).toBe(2);
    await env.DB.prepare("UPDATE sites SET name = 'New name' WHERE id = 'b.com'").run();
    const report = await (await api('breakdown?site=all&period=30d')).json<Breakdown>();
    expect(report.projects).toMatchObject([{ id: 'b.com', name: 'New name' }]);
    await env.DB.prepare('UPDATE sites SET removed_at = datetime(\'now\')').run();
    expect((await api('breakdown?site=all&period=30d')).status).toBe(404);
  });

  it('stays behind the login', async () => {
    expect((await call(new Request(`${BASE}/dashboard/api/breakdown?site=all`))).status).toBe(403);
    expect((await call(new Request(`${BASE}/public/all`))).status).toBe(404);
    for (const path of ['stats?site=all&slug=index', 'stats/batch?site=all&slugs=index', 'popular?site=all']) {
      expect(await (await call(new Request(`${BASE}/api/v1/${path}`))).json(), path).toEqual({ error: 'Unknown site' });
    }
  });
});

describe('series', () => {
  const now = new Date('2026-12-20T12:00:00Z');

  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
  });

  it('gives every metric per bucket, with zeros and nulls for an empty bucket', async () => {
    await seed([
      { at: '2026-12-20 09:00:00', hash: 'a', engaged: 30_000 },
      { at: '2026-12-20 09:05:00', hash: 'a', engaged: 0 },
      { at: '2026-12-20 10:00:00', hash: 'b', engaged: 10_000 },
      { at: '2026-12-20 10:30:00', hash: null },
      { at: '2026-12-20 11:00:00', type: 'like', value: 3 },
      { at: '2026-12-18 08:00:00', hash: 'c' },
    ]);

    const { series } = await getBreakdown(env.DB, 'example.com', '7d', null, now);

    expect(series.points.map((p) => p.bucket)).toEqual([
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ]);
    expect(series.points[6]).toMatchObject({
      views: 4,
      visitors: 2,
      likes: 3,
      bounce_rate: 0.5,
      avg_engaged_seconds: 20,
      views_per_visitor: 1.5,
    });
    expect(series.points[4]).toMatchObject({
      views: 1,
      visitors: 1,
      likes: 0,
      bounce_rate: 1,
      avg_engaged_seconds: null,
      views_per_visitor: 1,
    });
    expect(series.points[5]).toMatchObject({
      views: 0,
      visitors: 0,
      likes: 0,
      bounce_rate: null,
      avg_engaged_seconds: null,
      views_per_visitor: null,
    });
  });

  it('places each visitor in the bucket of their first view for bounce rate', async () => {
    await seed([
      { at: '2026-12-19 09:00:00', hash: 'a' },
      { at: '2026-12-20 09:00:00', hash: 'a' },
    ]);

    const { summary, series } = await getBreakdown(env.DB, 'example.com', '7d', null, now);

    expect(summary.bounce_rate).toBe(0);
    expect(series.points[5].bounce_rate).toBe(0);
    expect(series.points[6].bounce_rate).toBeNull();
  });

  it('does not count a multi-hour visit as a bounce in each hour', async () => {
    await seed([
      { at: '2026-12-20 09:58:00', hash: 'multi', slug: 'a' },
      { at: '2026-12-20 10:02:00', hash: 'multi', slug: 'b' },
      { at: '2026-12-20 10:15:00', hash: 'single', slug: 'a' },
    ]);

    const { summary, series } = await getBreakdown(env.DB, 'example.com', '24h', null, now);
    const byBucket = Object.fromEntries(series.points.map((p) => [p.bucket, p]));

    expect(summary.bounce_rate).toBeCloseTo(0.5);
    expect(byBucket['2026-12-20 09:00'].bounce_rate).toBe(0);
    expect(byBucket['2026-12-20 10:00'].bounce_rate).toBe(1);

    const filtered = await getBreakdown(env.DB, 'example.com', '24h', 'a', now);
    const filteredByBucket = Object.fromEntries(filtered.series.points.map((p) => [p.bucket, p]));
    expect(filteredByBucket['2026-12-20 09:00'].bounce_rate).toBe(0);
    expect(filteredByBucket['2026-12-20 10:00'].bounce_rate).toBe(1);
  });

  it('with a page filter, gives no bounce rate to a bucket where the page had no views', async () => {
    await seed([
      { at: '2026-12-19 09:00:00', hash: 'v', slug: 'b' },
      { at: '2026-12-20 09:00:00', hash: 'v', slug: 'a' },
    ]);

    const { series } = await getBreakdown(env.DB, 'example.com', '7d', 'a', now);

    expect(series.points[5]).toMatchObject({ views: 0, visitors: 0, bounce_rate: null });
    expect(series.points[6].bounce_rate).toBe(0);
  });

  it('counts views from outside the site, leaving out clicks between its own pages', async () => {
    await seed([
      { at: '2026-12-20 09:00:00', hash: 'a' },
      { at: '2026-12-20 09:05:00', hash: 'a', group: 'internal', referrer: 'example.com' },
      { at: '2026-12-20 10:00:00', hash: 'b', group: 'search', referrer: 'google.com' },
      { at: '2026-12-13 10:00:00', hash: 'c', group: 'internal', referrer: 'example.com' },
    ]);

    const data = await getBreakdown(env.DB, 'example.com', '7d', null, now);

    expect(data.summary).toMatchObject({ views: 3, external_views: 2 });
    expect(data.previous).toMatchObject({ views: 1, external_views: 0 });
  });

  it('aligns the previous series by index, one window earlier', async () => {
    await seed([
      { at: '2026-12-20 09:00:00', hash: 'a' },
      { at: '2026-12-13 09:00:00', hash: 'b', engaged: 4000 },
      { at: '2026-12-13 10:00:00', hash: 'c' },
      { at: '2026-12-13 11:00:00', type: 'like', value: 2 },
      { at: '2026-12-07 09:00:00', hash: 'd' },
    ]);

    const { series } = await getBreakdown(env.DB, 'example.com', '7d', null, now);

    expect(series.previous).toHaveLength(7);
    expect(series.previous.map((p) => p.bucket)).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
    ]);
    expect(series.previous[6]).toMatchObject({
      views: 2,
      visitors: 2,
      likes: 2,
      bounce_rate: 1,
      avg_engaged_seconds: 4,
      views_per_visitor: 1,
    });
    expect(series.previous[0]).toMatchObject({ views: 1, visitors: 1 });
    expect(series.previous[3]).toMatchObject({ views: 0, bounce_rate: null });
    expect('top_source' in series.previous[6]).toBe(false);
  });

  it('names the biggest source of each bucket, merging names and skipping internal traffic', async () => {
    await seed([
      { at: '2026-12-17 09:00:00', referrer: 'news.ycombinator.com', group: 'social' },
      { at: '2026-12-17 09:01:00', referrer: 'news.ycombinator.com', group: 'social' },
      { at: '2026-12-17 09:02:00', referrer: 't.co', group: 'social' },
      { at: '2026-12-17 09:03:00', referrer: 'twitter.com', group: 'social' },
      { at: '2026-12-17 09:04:00', referrer: 'twitter.com', group: 'social' },
      ...Array.from({ length: 5 }, (_, i) => ({
        at: `2026-12-17 10:0${i}:00`,
        referrer: 'internal',
        group: 'internal',
      })),
      { at: '2026-12-16 09:00:00' },
      { at: '2026-12-16 09:01:00', type: 'like' as const, referrer: 'x.com', group: 'social' },
      { at: '2026-12-15 09:00:00', referrer: 'internal', group: 'internal' },
      { at: '2026-12-14 09:00:00', referrer: 'chatgpt.com', group: 'ai' },
      { at: '2026-12-14 09:01:00', referrer: 'other', group: 'other' },
      { at: '2026-12-14 09:02:00', referrer: 'other', group: 'other' },
    ]);

    const { series } = await getBreakdown(env.DB, 'example.com', '7d', null, now);
    const sources = Object.fromEntries(series.points.map((p) => [p.bucket, p.top_source]));

    expect(sources['2026-12-17']).toEqual({ name: 'X', channel: 'social', views: 3 });
    expect(sources['2026-12-16']).toEqual({ name: 'Direct', channel: 'direct', views: 1 });
    expect(sources['2026-12-15']).toBeNull();
    expect(sources['2026-12-14']).toEqual({ name: 'Other websites', channel: 'other', views: 2 });
    expect(sources['2026-12-18']).toBeNull();
  });
});

describe('sources with several addresses', () => {
  const now = new Date('2026-12-20T12:00:00Z');
  const views = (count: number, referrer: string, group: string, at = '2026-12-17 09:00:00') =>
    Array.from({ length: count }, () => ({ at, referrer, group }));

  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
  });

  it('joins them before the chart picks the top source, as in the details of that day', async () => {
    await seed([
      ...views(6, 'direct', 'direct'),
      ...views(5, 'github.com', 'social'),
      ...views(5, 'reddit.com', 'social'),
      ...views(4, 'google.com', 'search'),
      ...views(4, 'google.co.id', 'search'),
    ]);
    const { series } = await getBreakdown(env.DB, 'example.com', '7d', null, now);
    const top = { name: 'Google', channel: 'search', views: 8 };
    expect(series.points.find(({ bucket }) => bucket === '2026-12-17')?.top_source).toEqual(top);

    const day = { from: new Date('2026-12-17T00:00:00Z'), end: new Date('2026-12-18T00:00:00Z') };
    const { sources } = await getBucketDetails(env.DB, 'example.com', day, null, {});
    expect(sources.slice(0, 2)).toEqual([top, { name: 'Direct', channel: 'direct', views: 6 }]);
  });

  it('joins them before the long lists are cut', async () => {
    const many = (count: number, each: number, at: string) =>
      Array.from({ length: count }, (_, i) => views(each, `site-${i}.example.org`, 'other', at)).flat();
    const google = (at: string) =>
      ['com', 'co.id', 'de', 'fr', 'es'].flatMap((end) => views(1, `google.${end}`, 'search', at));
    await seed([...many(101, 2, '2026-12-17 09:00:00'), ...google('2026-12-17 09:00:00')]);
    await seed([...many(501, 2, '2026-12-10 09:00:00'), ...google('2026-12-10 09:00:00')]);

    const { referrers } = await getBreakdown(env.DB, 'example.com', '7d', null, now);
    expect(referrers[0]).toEqual({ name: 'Google', channel: 'search', views: 5, previous_views: 5 });

    const day = { from: new Date('2026-12-17T00:00:00Z'), end: new Date('2026-12-18T00:00:00Z') };
    const { sources } = await getBucketDetails(env.DB, 'example.com', day, null, {});
    expect(sources[0]).toEqual({ name: 'Google', channel: 'search', views: 5 });
  });

  it('gives a listed website its earlier views, however many websites had more', async () => {
    await seed([
      ...views(5, 'google.com', 'search'),
      ...['google.com', 'google.co.id'].flatMap((host) => views(1, host, 'search', '2026-12-10 09:00:00')),
      ...Array.from({ length: 500 }, (_, i) => views(3, `site-${i}.example.org`, 'other', '2026-12-10 09:00:00')).flat(),
    ]);
    const { referrers } = await getBreakdown(env.DB, 'example.com', '7d', null, now);
    expect(referrers).toEqual([{ name: 'Google', channel: 'search', views: 5, previous_views: 2 }]);
  });

  it('names the same source in the chart and its details when many have equal views', async () => {
    await seed([
      ...views(1, 'direct', 'direct'),
      ...Array.from({ length: 150 }, (_, i) => views(1, `m${i}.example.org`, 'other')).flat(),
    ]);
    const { series } = await getBreakdown(env.DB, 'example.com', '7d', null, now);
    const day = { from: new Date('2026-12-17T00:00:00Z'), end: new Date('2026-12-18T00:00:00Z') };
    const { sources } = await getBucketDetails(env.DB, 'example.com', day, null, {});
    expect(sources).toHaveLength(5);
    expect(sources[0]).toEqual({ name: 'Direct', channel: 'direct', views: 1 });
    expect(series.points.find(({ bucket }) => bucket === '2026-12-17')?.top_source).toEqual(sources[0]);
  });

  it('keeps views without a referrer in one source, also when it is empty as in version 1', async () => {
    await seed([...views(4, 'other', 'other'), ...views(3, 'google.com', 'search')]);
    await env.DB.prepare("UPDATE events SET referrer = '' WHERE id IN (SELECT id FROM events WHERE referrer = 'other' LIMIT 2)").run();
    await env.DB.prepare("UPDATE events SET referrer = NULL WHERE id = (SELECT id FROM events WHERE referrer = 'other')").run();
    const { series, referrers } = await getBreakdown(env.DB, 'example.com', '7d', null, now);
    expect(series.points.find(({ bucket }) => bucket === '2026-12-17')?.top_source).toEqual({
      name: 'Other websites',
      channel: 'other',
      views: 4,
    });
    expect(referrers.map(({ name, views: count }) => [name, count])).toEqual([['other', 4], ['Google', 3]]);
    const filtered = await getBreakdown(env.DB, 'example.com', '7d', null, now, 0, { referrer: 'other' });
    expect(filtered.summary.views).toBe(4);
  });
});

describe('lists compared with the previous period', () => {
  const now = new Date('2026-12-20T12:00:00Z');

  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
  });

  it('adds previous_views to pages and lists at most 50', async () => {
    await seed([
      { at: '2026-12-19 09:00:00', hash: 'a', slug: 'home' },
      { at: '2026-12-19 09:01:00', hash: 'b', slug: 'home' },
      { at: '2026-12-19 09:02:00', hash: 'b', slug: 'home' },
      { at: '2026-12-19 09:03:00', hash: 'a', slug: 'post' },
      { at: '2026-12-10 09:00:00', hash: 'c', slug: 'home' },
      { at: '2026-12-10 09:01:00', hash: 'c', slug: 'old' },
      { at: '2026-12-10 09:02:00', type: 'like', slug: 'post', value: 4 },
    ]);

    const { pages } = await getBreakdown(env.DB, 'example.com', '7d', null, now);

    expect(pages.map(({ slug, views, previous_views }) => ({ slug, views, previous_views }))).toEqual([
      { slug: 'home', views: 3, previous_views: 1 },
      { slug: 'post', views: 1, previous_views: 0 },
    ]);

    const filtered = await getBreakdown(env.DB, 'example.com', '7d', 'home', now);
    expect(filtered.pages.map(({ slug, previous_views }) => ({ slug, previous_views }))).toEqual([
      { slug: 'home', previous_views: 1 },
    ]);
  });

  it('caps the page list at 50', async () => {
    await seed(Array.from({ length: 55 }, (_, i) => ({ at: '2026-12-19 09:00:00', hash: `h${i}`, slug: `page-${i}` })));

    const { pages } = await getBreakdown(env.DB, 'example.com', '7d', null, now);

    expect(pages).toHaveLength(50);
  });

  it('adds visitors, engaged time and previous_views to channels, without channels seen only before', async () => {
    await seed([
      { at: '2026-12-19 09:00:00', hash: 'a', group: 'search', referrer: 'google.com', engaged: 10_000 },
      { at: '2026-12-19 09:01:00', hash: 'a', group: 'search', referrer: 'google.com', engaged: 20_000 },
      { at: '2026-12-19 09:02:00', hash: 'b', group: 'search', referrer: 'google.com' },
      { at: '2026-12-19 09:03:00', hash: 'c' },
      { at: '2026-12-19 09:04:00', hash: 'c', group: 'internal', referrer: 'internal' },
      { at: '2026-12-10 09:00:00', hash: 'd', group: 'search', referrer: 'google.com' },
      { at: '2026-12-10 09:01:00', hash: 'e', group: 'search', referrer: 'google.com' },
      { at: '2026-12-10 09:02:00', hash: 'f', group: 'social', referrer: 't.co' },
    ]);

    const { channels } = await getBreakdown(env.DB, 'example.com', '7d', null, now);

    expect(channels).toEqual([
      { channel: 'search', views: 3, visitors: 2, timed_views: 2, avg_engaged_seconds: 15, previous_views: 2 },
      { channel: 'direct', views: 1, visitors: 1, timed_views: 0, avg_engaged_seconds: null, previous_views: 0 },
    ]);
  });

  it('adds previous_views to referrers, merged by name, and lists at most 20', async () => {
    await seed([
      { at: '2026-12-19 09:00:00', referrer: 't.co', group: 'social' },
      { at: '2026-12-10 09:00:00', referrer: 'twitter.com', group: 'social' },
      { at: '2026-12-10 09:01:00', referrer: 'twitter.com', group: 'social' },
      { at: '2026-12-10 09:02:00', referrer: 'x.com', group: 'social' },
      { at: '2026-12-10 09:03:00', referrer: 'reddit.com', group: 'social' },
    ]);

    const { referrers } = await getBreakdown(env.DB, 'example.com', '7d', null, now);

    expect(referrers).toEqual([{ name: 'X', channel: 'social', views: 1, previous_views: 3 }]);

    await seed(
      Array.from({ length: 25 }, (_, i) => ({
        at: '2026-12-19 10:00:00',
        referrer: `site-${i}.example.org`,
        group: 'other',
      })),
    );
    const many = await getBreakdown(env.DB, 'example.com', '7d', null, now);
    expect(many.referrers).toHaveLength(20);
  });

  it('adds the average engaged time to devices', async () => {
    await seed([
      { at: '2026-12-19 09:00:00', device: 'desktop', engaged: 10_000 },
      { at: '2026-12-19 09:01:00', device: 'desktop', engaged: 20_000 },
      { at: '2026-12-19 09:02:00', device: 'desktop' },
      { at: '2026-12-19 09:03:00', device: 'mobile' },
    ]);

    const { devices } = await getBreakdown(env.DB, 'example.com', '7d', null, now);

    expect(devices).toEqual([
      { name: 'desktop', views: 3, timed_views: 2, avg_engaged_seconds: 15 },
      { name: 'mobile', views: 1, timed_views: 0, avg_engaged_seconds: null },
    ]);
  });
});

describe('all-time and source filters', () => {
  const now = new Date('2026-12-20T12:00:00Z');

  // Some tests read these fixed dates through the worker, which uses the clock.
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now });
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts all-time months at the first event and has no previous period', async () => {
    await seed([
      { at: '2025-03-15 10:00:00', slug: 'old', hash: 'old' },
      { at: '2026-02-01 10:00:00', slug: 'middle', hash: 'middle' },
      { at: '2026-12-19 10:00:00', slug: 'current', hash: 'current' },
    ]);

    const data = await getBreakdown(env.DB, 'example.com', 'all', null, now);

    expect(data.range).toEqual({ from: '1970-01-01T00:00:00.000Z', to: now.toISOString() });
    expect(data.series.granularity).toBe('month');
    expect(data.series.points.map(({ bucket }) => bucket)).toHaveLength(22);
    expect(data.series.points[0].bucket).toBe('2025-03');
    expect(data.series.points.at(-1)?.bucket).toBe('2026-12');
    expect(data.series.previous).toEqual([]);
    expect(data.previous).toMatchObject({ views: 0, likes: 0, visitors: 0, external_views: 0 });
  });

  it('keeps the current month as the only all-time bucket for an empty site', async () => {
    const data = await getBreakdown(env.DB, 'example.com', 'all', null, now);

    expect(data.series.points.map(({ bucket, views }) => ({ bucket, views }))).toEqual([
      { bucket: '2026-12', views: 0 },
    ]);
    expect(data.series.previous).toEqual([]);
  });

  it('applies channel filters to current, previous, live, page, and source breakdowns', async () => {
    await seed([
      {
        at: '2026-12-20 11:59:00',
        slug: 'landing',
        hash: 'a',
        group: 'search',
        referrer: 'google.com',
        engaged: 15_000,
        scroll: 100,
      },
      { at: '2026-12-20 11:58:00', slug: 'internal', hash: 'a', group: 'internal', referrer: 'example.com' },
      { at: '2026-12-19 11:00:00', slug: 'landing', hash: 'a', group: 'search', referrer: 'google.com', scroll: 70 },
      { at: '2026-12-10 10:00:00', slug: 'landing', hash: 'b', group: 'search', referrer: 'google.com' },
      { at: '2026-12-20 11:57:00', slug: 'social', hash: 'c', group: 'social', referrer: 't.co' },
      { at: '2026-12-20 11:56:00', slug: 'direct', hash: 'd', group: 'direct', referrer: 'direct' },
      { at: '2026-12-20 11:55:00', type: 'like', slug: 'direct', group: 'direct', referrer: 'direct', value: 4 },
    ]);

    const data = await getBreakdown(env.DB, 'example.com', '7d', null, now, 0, { channel: 'search' });
    const page = await getBreakdown(env.DB, 'example.com', '7d', 'landing', now, 0, { channel: 'search' });

    expect(data.summary).toMatchObject({ views: 2, likes: 0, visitors: 1, external_views: 2 });
    expect(await getLiveVisitors(env.DB, 'example.com', { channel: 'search' }, null, now)).toBe(1);
    expect(data.previous).toMatchObject({ views: 1, likes: 0, visitors: 1 });
    expect(data.summary.bounce_rate).toBe(0);
    expect(data.pages).toEqual([
      {
        slug: 'landing',
        path: '/landing/',
        views: 2,
        visitors: 1,
        timed_views: 1,
        avg_engaged_seconds: 15,
        reading_views: 1,
        completed_reads: 1,
        scroll_views: 2,
        avg_scroll_depth: 85,
        likes: 0,
        previous_views: 1,
      },
    ]);
    expect(data.channels).toEqual([
      { channel: 'search', views: 2, visitors: 1, timed_views: 1, avg_engaged_seconds: 15, previous_views: 1 },
    ]);
    expect(data.referrers).toEqual([{ name: 'Google', channel: 'search', views: 2, previous_views: 1 }]);
    expect(data.devices).toEqual([{ name: 'desktop', views: 2, timed_views: 1, avg_engaged_seconds: 15 }]);
    expect(data.series.points.at(-1)).toMatchObject({
      bucket: '2026-12-20',
      views: 1,
      top_source: { name: 'Google', channel: 'search', views: 1 },
      top_page: { slug: 'landing', path: '/landing/', views: 1 },
    });
    expect(page.summary.views).toBe(2);
    expect(page.series.points.at(-1)?.top_page).toEqual({ slug: 'landing', path: '/landing/', views: 1 });

    const direct = await getBreakdown(env.DB, 'example.com', '7d', null, now, 0, { channel: 'direct' });
    expect(direct.summary).toMatchObject({ views: 1, likes: 0 });
    expect(direct.pages[0].likes).toBe(0);
  });

  it('classifies historical Gemini rows as AI while keeping Google, campaigns, and internal traffic separate', async () => {
    await seed([
      { at: '2026-12-20 11:00:00', hash: 'google-1', referrer: 'google.com', group: 'search' },
      { at: '2026-12-20 11:01:00', hash: 'google-2', referrer: 'google.co.id', group: 'search' },
      { at: '2026-12-20 11:02:00', hash: 'gemini-search', referrer: 'gemini.google.com', group: 'search' },
      { at: '2026-12-20 11:03:00', hash: 'gemini-other-1', referrer: 'labs.gemini.google.com', group: 'other' },
      { at: '2026-12-20 11:04:00', hash: 'gemini-other-2', referrer: 'labs.gemini.google.com', group: 'other' },
      {
        at: '2026-12-20 11:05:00',
        hash: 'gemini-campaign',
        referrer: 'gemini.google.com',
        group: 'campaign',
        utm: ['gemini-campaign', 'referral', 'launch'],
      },
      { at: '2026-12-20 11:06:00', hash: 'gemini-internal', referrer: 'gemini.google.com', group: 'internal' },
      { at: '2026-12-10 11:00:00', hash: 'previous-google', referrer: 'google.co.id', group: 'search' },
      { at: '2026-12-10 11:01:00', hash: 'previous-gemini-search', referrer: 'gemini.google.com', group: 'search' },
      { at: '2026-12-10 11:02:00', hash: 'previous-gemini-other', referrer: 'labs.gemini.google.com', group: 'other' },
      {
        at: '2026-12-10 11:03:00',
        hash: 'previous-gemini-campaign-1',
        referrer: 'gemini.google.com',
        group: 'campaign',
        utm: ['gemini-campaign', 'referral', 'launch'],
      },
      {
        at: '2026-12-10 11:04:00',
        hash: 'previous-gemini-campaign-2',
        referrer: 'gemini.google.com',
        group: 'campaign',
        utm: ['gemini-campaign', 'referral', 'launch'],
      },
      { at: '2026-12-10 11:05:00', hash: 'previous-gemini-internal', referrer: 'gemini.google.com', group: 'internal' },
    ]);

    const data = await getBreakdown(env.DB, 'example.com', '7d', null, now);
    const ai = await getBreakdown(env.DB, 'example.com', '7d', null, now, 0, { channel: 'ai' });
    const search = await getBreakdown(env.DB, 'example.com', '7d', null, now, 0, { channel: 'search' });
    const campaign = await getBreakdown(env.DB, 'example.com', '7d', null, now, 0, { channel: 'campaign' });
    const internal = await getBreakdown(env.DB, 'example.com', '7d', null, now, 0, { channel: 'internal' });

    expect(data.channels).toContainEqual({
      channel: 'ai',
      views: 3,
      visitors: 3,
      timed_views: 0,
      avg_engaged_seconds: null,
      previous_views: 2,
    });
    expect(data.channels).not.toContainEqual(expect.objectContaining({ channel: 'internal' }));
    expect(data.referrers).toContainEqual({ name: 'Gemini', channel: 'ai', views: 3, previous_views: 2 });
    expect(data.referrers).toContainEqual({ name: 'Gemini', channel: 'campaign', views: 1, previous_views: 2 });
    expect(data.referrers).toContainEqual({ name: 'Google', channel: 'search', views: 2, previous_views: 1 });
    expect(data.series.points.at(-1)?.top_source).toEqual({ name: 'Gemini', channel: 'ai', views: 3 });

    expect(ai.summary).toMatchObject({ views: 3 });
    expect(ai.previous).toMatchObject({ views: 2 });
    expect(ai.channels.map(({ channel }) => channel)).toEqual(['ai']);
    expect(ai.referrers).toEqual([{ name: 'Gemini', channel: 'ai', views: 3, previous_views: 2 }]);
    expect(search.summary).toMatchObject({ views: 2 });
    expect(search.previous).toMatchObject({ views: 1 });
    expect(search.referrers).toEqual([{ name: 'Google', channel: 'search', views: 2, previous_views: 1 }]);
    expect(campaign.summary).toMatchObject({ views: 1 });
    expect(campaign.previous).toMatchObject({ views: 2 });
    expect(campaign.channels.map(({ channel }) => channel)).toEqual(['campaign']);
    expect(internal.summary).toMatchObject({ views: 1 });
    expect(internal.previous).toMatchObject({ views: 1 });
    expect(internal.channels.map(({ channel }) => channel)).toEqual(['internal']);
  });

  it('keeps entry page metrics to non-internal views and filters grouped referrers exactly', async () => {
    await seed([
      {
        at: '2026-12-20 11:00:00',
        slug: 'landing',
        hash: 'a',
        group: 'search',
        referrer: 'google.com',
        engaged: 10_000,
        scroll: 100,
      },
      { at: '2026-12-20 11:01:00', slug: 'landing', hash: 'b', group: 'search', referrer: 'google.com', scroll: 50 },
      {
        at: '2026-12-20 11:02:00',
        slug: 'landing',
        hash: 'c',
        group: 'internal',
        referrer: 'example.com',
        engaged: 60_000,
        scroll: 10,
      },
      { at: '2026-12-20 11:03:00', slug: 'internal', hash: 'i1', group: 'internal', referrer: 'example.com' },
      { at: '2026-12-20 11:04:00', slug: 'internal', hash: 'i2', group: 'internal', referrer: 'example.com' },
      { at: '2026-12-20 11:05:00', slug: 'internal', hash: 'i3', group: 'internal', referrer: 'example.com' },
      { at: '2026-12-20 11:06:00', slug: 'about', hash: 'd', group: 'direct', referrer: 'direct' },
      { at: '2026-12-20 11:07:00', type: 'like', slug: 'landing', group: 'direct', referrer: 'direct', value: 5 },
      {
        at: '2026-12-20 11:08:00',
        slug: 'reddit',
        hash: 'r',
        group: 'social',
        referrer: 'reddit.com',
        utm: ['google', null, 'weekly'],
      },
      { at: '2026-12-20 11:09:00', slug: 'digest', hash: 'w', group: 'campaign', referrer: 'Weekly Digest' },
      { at: '2026-12-20 11:10:00', slug: 'newsletter', hash: 'n', group: 'campaign', referrer: 'newsletter' },
    ]);

    const data = await getBreakdown(env.DB, 'example.com', '7d', null, now);
    const google = await getBreakdown(env.DB, 'example.com', '7d', null, now, 0, { referrer: 'Google' });
    const digest = await getBreakdown(env.DB, 'example.com', '7d', null, now, 0, { referrer: 'Weekly Digest' });
    const newsletter = await getBreakdown(env.DB, 'example.com', '7d', null, now, 0, { referrer: 'newsletter' });

    expect(data.entry_pages).toEqual([
      {
        slug: 'landing',
        path: '/landing/',
        views: 2,
        visitors: 2,
        timed_views: 1,
        avg_engaged_seconds: 10,
        scroll_views: 2,
        avg_scroll_depth: 75,
        likes: 0,
        previous_views: 0,
      },
      {
        slug: 'about',
        path: '/about/',
        views: 1,
        visitors: 1,
        timed_views: 0,
        avg_engaged_seconds: null,
        scroll_views: 0,
        avg_scroll_depth: null,
        likes: 0,
        previous_views: 0,
      },
      {
        slug: 'digest',
        path: '/digest/',
        views: 1,
        visitors: 1,
        timed_views: 0,
        avg_engaged_seconds: null,
        scroll_views: 0,
        avg_scroll_depth: null,
        likes: 0,
        previous_views: 0,
      },
      {
        slug: 'newsletter',
        path: '/newsletter/',
        views: 1,
        visitors: 1,
        timed_views: 0,
        avg_engaged_seconds: null,
        scroll_views: 0,
        avg_scroll_depth: null,
        likes: 0,
        previous_views: 0,
      },
      {
        slug: 'reddit',
        path: '/reddit/',
        views: 1,
        visitors: 1,
        timed_views: 0,
        avg_engaged_seconds: null,
        scroll_views: 0,
        avg_scroll_depth: null,
        likes: 0,
        previous_views: 0,
      },
    ]);
    expect(google.summary.views).toBe(2);
    expect(google.pages.map(({ slug }) => slug)).toEqual(['landing']);
    expect(digest.summary.views).toBe(1);
    expect(digest.pages[0].slug).toBe('digest');
    expect(newsletter.summary.views).toBe(1);
    expect(newsletter.pages[0].slug).toBe('newsletter');
  });

  it('remaps only the newly known historical other hosts to their effective channels', async () => {
    await seed([
      { at: '2026-12-20 11:00:00', slug: 'yandex', hash: 'y', group: 'other', referrer: 'ya.ru' },
      { at: '2026-12-20 11:01:00', slug: 'grok', hash: 'g', group: 'other', referrer: 'grok.com' },
      { at: '2026-12-20 11:02:00', slug: 'deepseek', hash: 'd', group: 'other', referrer: 'deepseek.com' },
      { at: '2026-12-20 11:03:00', slug: 'daily', hash: 'a', group: 'other', referrer: 'daily.dev' },
      { at: '2026-12-20 11:04:00', slug: 'substack', hash: 's', group: 'other', referrer: 'substack.com' },
      { at: '2026-12-20 11:05:00', slug: 'hashnode', hash: 'h', group: 'other', referrer: 'hashnode.dev' },
      { at: '2026-12-20 11:06:00', slug: 'other', hash: 'o', group: 'other', referrer: 'unknown.example' },
    ]);

    const data = await getBreakdown(env.DB, 'example.com', '7d', null, now);
    const search = await getBreakdown(env.DB, 'example.com', '7d', null, now, 0, { channel: 'search' });
    const ai = await getBreakdown(env.DB, 'example.com', '7d', null, now, 0, { channel: 'ai' });
    const social = await getBreakdown(env.DB, 'example.com', '7d', null, now, 0, { channel: 'social' });
    const other = await getBreakdown(env.DB, 'example.com', '7d', null, now, 0, { channel: 'other' });

    expect(data.channels.map(({ channel, views }) => ({ channel, views }))).toEqual([
      { channel: 'social', views: 3 },
      { channel: 'ai', views: 2 },
      { channel: 'other', views: 1 },
      { channel: 'search', views: 1 },
    ]);
    expect(search.summary.views).toBe(1);
    expect(search.referrers).toEqual([{ name: 'Yandex', channel: 'search', views: 1, previous_views: 0 }]);
    expect(ai.summary.views).toBe(2);
    expect(social.summary.views).toBe(3);
    expect(other.summary.views).toBe(1);
  });

  it('filters exact device, browser, and OS rows, composes them, and returns every country', async () => {
    const countries = ['US', 'CA', 'DE', 'ID', 'IN', 'GB', 'FR', 'NL', 'BR', 'JP', 'SG'];
    const countryViews = countries.map((country, index) => ({
      at: '2026-12-20 11:00:00',
      slug: 'country-' + index,
      hash: 'country-' + index,
      country,
      city: 'City ' + country,
      device: 'tablet',
    }));
    await seed([
      ...countryViews,
      {
        at: '2026-12-20 11:01:00',
        slug: 'target',
        hash: 'target-search',
        group: 'search',
        referrer: 'google.com',
        country: 'US',
        city: 'Boston',
        device: 'desktop',
        browser: 'Chrome',
        os: 'Windows',
      },
      {
        at: '2026-12-20 11:02:00',
        slug: 'target',
        hash: 'target-canada',
        group: 'search',
        referrer: 'google.com',
        country: 'CA',
        city: 'Boston',
        device: 'desktop',
        browser: 'Chrome',
        os: 'Windows',
      },
      {
        at: '2026-12-20 11:03:00',
        slug: 'target',
        hash: 'target-seattle',
        group: 'search',
        referrer: 'google.com',
        country: 'US',
        city: 'Seattle',
        device: 'desktop',
        browser: 'Chrome',
        os: 'Windows',
      },
      {
        at: '2026-12-20 11:04:00',
        slug: 'target',
        hash: 'target-social',
        group: 'social',
        referrer: 'reddit.com',
        country: 'CA',
        device: 'desktop',
        browser: 'Chrome',
        os: 'Windows',
      },
      {
        at: '2026-12-20 11:05:00',
        slug: 'other-browser',
        hash: 'other-browser',
        group: 'campaign',
        referrer: 'newsletter',
        country: 'DE',
        device: 'tablet',
        browser: 'Other',
        os: 'Other',
      },
      {
        at: '2026-12-20 11:06:00',
        slug: 'mobile-page',
        hash: 'mobile',
        group: 'search',
        referrer: 'google.com',
        country: 'ID',
        device: 'mobile',
        browser: 'Safari',
        os: 'iOS',
      },
      {
        at: '2026-12-20 11:07:00',
        type: 'like',
        slug: 'target',
        group: 'direct',
        referrer: 'direct',
        country: 'US',
        device: 'desktop',
        browser: 'Chrome',
        os: 'Windows',
        value: 3,
      },
    ]);

    const all = await breakdown('site=example.com&period=7d');
    const mobile = await breakdown('site=example.com&period=7d&device=mobile');
    const browserOther = await breakdown('site=example.com&period=7d&browser=Other');
    const osOther = await breakdown('site=example.com&period=7d&os=Other');
    const desktop = await breakdown('site=example.com&period=7d&device=desktop');
    const composed = await breakdown(
      'site=example.com&period=7d&page=target&channel=search&referrer=Google&device=desktop&browser=Chrome&os=Windows&country=US&city=US%3ABoston',
    );

    expect(all.countries).toHaveLength(11);
    expect(all.countries.map(({ code }) => code)).toContain('SG');
    expect(all.cities.length).toBeGreaterThan(10);
    expect(all.cities).toContainEqual({ city: 'City SG', country: 'SG', views: 1 });
    expect(all.cities).toContainEqual({ city: 'Boston', country: 'US', views: 1 });
    expect(all.cities).toContainEqual({ city: 'Boston', country: 'CA', views: 1 });
    expect(mobile.summary.views).toBe(1);
    expect(mobile.pages.map(({ slug }) => slug)).toEqual(['mobile-page']);
    expect(mobile.devices).toEqual([{ name: 'mobile', views: 1, timed_views: 0, avg_engaged_seconds: null }]);
    expect(browserOther.summary.views).toBe(1);
    expect(browserOther.browsers).toEqual([{ name: 'Other', views: 1 }]);
    expect(osOther.summary.views).toBe(1);
    expect(osOther.operating_systems).toEqual([{ name: 'Other', views: 1 }]);
    expect(desktop.summary).toMatchObject({ views: 4, likes: 3 });
    expect(composed.summary).toMatchObject({ views: 1, likes: 0 });
    expect(composed.pages.map(({ slug }) => slug)).toEqual(['target']);
    expect(composed.channels.map(({ channel }) => channel)).toEqual(['search']);
    expect(composed.referrers.map(({ name }) => name)).toEqual(['Google']);
    expect(composed.devices.map(({ name }) => name)).toEqual(['desktop']);
    expect(composed.browsers.map(({ name }) => name)).toEqual(['Chrome']);
    expect(composed.operating_systems.map(({ name }) => name)).toEqual(['Windows']);
    expect(composed.countries).toEqual([{ code: 'US', views: 1 }]);
    expect(composed.cities).toEqual([{ city: 'Boston', country: 'US', views: 1 }]);
  });

  it('applies every report exclusion and exact referrer pairs, including unknown geography', async () => {
    await seed([
      {
        at: '2026-12-20 11:00:00',
        slug: 'keep-direct',
        hash: 'keep-direct',
        group: 'direct',
        referrer: 'direct',
        country: 'US',
        city: 'Boston',
      },
      {
        at: '2026-12-20 11:01:00',
        slug: 'blocked-page',
        hash: 'blocked-page',
        group: 'search',
        referrer: 'google.com',
        country: 'US',
        city: 'Boston',
      },
      {
        at: '2026-12-20 11:02:00',
        slug: 'internal-page',
        hash: 'internal-page',
        group: 'internal',
        referrer: 'example.com',
        country: 'US',
        city: 'Boston',
      },
      {
        at: '2026-12-20 11:03:00',
        slug: 'search-google',
        hash: 'search-google',
        group: 'search',
        referrer: 'google.com',
        country: 'US',
        city: 'Boston',
      },
      {
        at: '2026-12-20 11:04:00',
        slug: 'campaign-google',
        hash: 'campaign-google',
        group: 'campaign',
        referrer: 'Google',
        country: 'US',
        city: 'Boston',
      },
      {
        at: '2026-12-20 11:05:00',
        slug: 'mobile-page',
        hash: 'mobile-page',
        group: 'social',
        referrer: 'reddit.com',
        country: 'US',
        city: 'Boston',
        device: 'mobile',
        browser: 'Safari',
        os: 'iOS',
      },
      {
        at: '2026-12-20 11:06:00',
        slug: 'firefox-page',
        hash: 'firefox-page',
        group: 'social',
        referrer: 'reddit.com',
        country: 'US',
        city: 'Boston',
        device: 'tablet',
        browser: 'Firefox',
        os: 'Windows',
      },
      {
        at: '2026-12-20 11:07:00',
        slug: 'linux-page',
        hash: 'linux-page',
        group: 'social',
        referrer: 'reddit.com',
        country: 'US',
        city: 'Boston',
        device: 'desktop',
        browser: 'Chrome',
        os: 'Linux',
      },
      {
        at: '2026-12-20 11:08:00',
        slug: 'canada-page',
        hash: 'canada-page',
        group: 'social',
        referrer: 'reddit.com',
        country: 'CA',
        city: 'Boston',
      },
      {
        at: '2026-12-20 11:09:00',
        slug: 'seattle-page',
        hash: 'seattle-page',
        group: 'social',
        referrer: 'reddit.com',
        country: 'US',
        city: 'Seattle',
      },
      {
        at: '2026-12-20 11:10:00',
        slug: 'unknown-page',
        hash: 'unknown-page',
        group: 'social',
        referrer: 'reddit.com',
        country: null,
        city: null,
        device: 'tablet',
        browser: 'Other',
        os: 'Other',
      },
      {
        at: '2026-12-20 11:11:00',
        type: 'like',
        slug: 'keep-direct',
        hash: 'keep-direct-like',
        value: 7,
        group: 'direct',
        referrer: 'direct',
        country: 'US',
        city: 'Boston',
      },
      {
        at: '2026-12-10 11:00:00',
        slug: 'blocked-page',
        hash: 'previous-blocked-page',
        group: 'search',
        referrer: 'google.com',
        country: 'US',
        city: 'Boston',
      },
      {
        at: '2026-12-11 11:00:00',
        slug: 'campaign-google',
        hash: 'previous-campaign-google',
        group: 'campaign',
        referrer: 'Google',
        country: 'US',
        city: 'Boston',
      },
    ]);

    const filtered = await breakdown(
      'site=example.com&period=7d&excludePage=blocked-page&excludeChannel=internal&excludeReferrer=search%3AGoogle&excludeDevice=mobile&excludeBrowser=Firefox&excludeOs=Linux&excludeCountry=CA&excludeCity=US%3ASeattle',
    );
    const unknownExcluded = await breakdown(
      'site=example.com&period=7d&excludeCountry=Unknown&excludeCity=Unknown%3AUnknown',
    );
    const unknownIncluded = await breakdown('site=example.com&period=7d&country=Unknown&city=Unknown%3AUnknown');

    expect(filtered.summary).toMatchObject({ views: 3, visitors: 3, likes: 0 });
    expect(filtered.previous.views).toBe(1);
    expect(filtered.pages).toContainEqual(expect.objectContaining({ slug: 'campaign-google', previous_views: 1 }));
    expect(filtered.pages.map(({ slug }) => slug)).toEqual(['campaign-google', 'keep-direct', 'unknown-page']);
    expect(filtered.channels.map(({ channel }) => channel)).toEqual(['campaign', 'direct', 'social']);
    expect(filtered.channels).toContainEqual(expect.objectContaining({ channel: 'campaign', previous_views: 1 }));
    expect(filtered.referrers).toContainEqual({ name: 'Google', channel: 'campaign', views: 1, previous_views: 1 });
    expect(filtered.referrers).not.toContainEqual(expect.objectContaining({ name: 'Google', channel: 'search' }));
    expect(filtered.countries).toEqual([
      { code: 'US', views: 2 },
      { code: 'Unknown', views: 1 },
    ]);
    expect(filtered.cities).toContainEqual({ city: 'Boston', country: 'US', views: 2 });
    expect(filtered.cities).toContainEqual({ city: 'Unknown', country: 'Unknown', views: 1 });
    expect(filtered.devices.map(({ name }) => name)).toEqual(['desktop', 'tablet']);
    expect(filtered.browsers.map(({ name }) => name)).toEqual(['Chrome', 'Other']);
    expect(filtered.operating_systems.map(({ name }) => name)).toEqual(['Windows', 'Other']);
    expect(filtered.series.points.reduce((views, point) => views + point.views, 0)).toBe(3);
    expect(filtered.series.previous.reduce((views, point) => views + point.views, 0)).toBe(1);
    expect(unknownExcluded.summary.views).toBe(10);
    expect(unknownExcluded.pages.map(({ slug }) => slug)).not.toContain('unknown-page');
    expect(unknownIncluded.summary.views).toBe(1);
    expect(unknownIncluded.pages.map(({ slug }) => slug)).toEqual(['unknown-page']);
  });

  it('rejects oversized or control-character dimension filters', async () => {
    const tooLong = 'x'.repeat(129);
    const invalidQueries = [
      `site=example.com&device=${tooLong}`,
      'site=example.com&browser=Chrome%00',
      'site=example.com&os=Windows%7F',
      'site=example.com&country=USA',
      'site=example.com&city=Boston',
      'site=example.com&city=US%3A',
      'site=example.com&excludeCountry=US%0A',
      'site=example.com&excludeCity=US%3A',
      'site=example.com&excludeReferrer=not-a-channel%3AGoogle',
    ];

    for (const query of invalidQueries) {
      const response = await call(new Request(`${BASE}/dashboard/api/breakdown?${query}`), devAccess());
      expect(response.status).toBe(400);
    }
  });
});

describe('hours and engagement', () => {
  const now = new Date('2026-12-21T12:00:00Z');

  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
  });

  it('counts page views by weekday (Monday is 0) and hour, only non-zero cells', async () => {
    await seed([
      { at: '2026-12-20 10:00:00' },
      { at: '2026-12-20 10:59:00' },
      { at: '2026-12-21 09:00:00' },
      { at: '2026-12-21 09:30:00', type: 'like' },
    ]);

    const { hours } = await getBreakdown(env.DB, 'example.com', '7d', null, now);

    expect(hours).toEqual([
      { day: 0, hour: 9, views: 1 },
      { day: 6, hour: 10, views: 2 },
    ]);
  });

  it('shifts weekday and hour to the viewer’s time zone', async () => {
    await seed([{ at: '2026-12-20 20:00:00' }, { at: '2026-12-20 10:00:00' }]);

    const { hours } = await getBreakdown(env.DB, 'example.com', '7d', null, now, 420);

    expect(hours).toEqual([
      { day: 0, hour: 3, views: 1 },
      { day: 6, hour: 17, views: 1 },
    ]);
  });

  it('returns no hours for an empty site', async () => {
    expect((await getBreakdown(env.DB, 'example.com', '7d', null, now)).hours).toEqual([]);
  });

  it('puts engaged page views in six fixed bins, edges inclusive on the low side', async () => {
    const engaged = [9999, 10_000, 29_999, 30_000, 59_999, 60_000, 179_999, 180_000, 599_999, 600_000, 0, null];
    await seed(engaged.map((ms, i) => ({ at: `2026-12-21 08:0${i % 10}:00`, engaged: ms })));

    const { engagement } = await getBreakdown(env.DB, 'example.com', '7d', null, now);

    expect(engagement).toEqual({
      bins: [
        { label: 'Under 10s', min_seconds: 0, max_seconds: 10, views: 1 },
        { label: '10–30s', min_seconds: 10, max_seconds: 30, views: 2 },
        { label: '30s–1m', min_seconds: 30, max_seconds: 60, views: 2 },
        { label: '1–3m', min_seconds: 60, max_seconds: 180, views: 2 },
        { label: '3–10m', min_seconds: 180, max_seconds: 600, views: 2 },
        { label: '10m+', min_seconds: 600, max_seconds: null, views: 1 },
      ],
      total: 10,
    });
  });

  it('puts scroll depth in four fixed bins and keeps engagement bins clean when engaged_ms is 0 or null', async () => {
    await seed([
      { at: '2026-12-21 08:00:00', slug: 'a', engaged: 0, scroll: 0 },
      { at: '2026-12-21 08:01:00', slug: 'a', engaged: null, scroll: 24 },
      { at: '2026-12-21 08:02:00', slug: 'a', engaged: 15_000, scroll: 25 },
      { at: '2026-12-21 08:03:00', slug: 'a', engaged: 20_000, scroll: 49 },
      { at: '2026-12-21 08:04:00', slug: 'b', engaged: 30_000, scroll: 50 },
      { at: '2026-12-21 08:05:00', slug: 'b', engaged: 30_000, scroll: 74 },
      { at: '2026-12-21 08:06:00', slug: 'b', engaged: 60_000, scroll: 75 },
      { at: '2026-12-21 08:07:00', slug: 'b', engaged: 60_000, scroll: 100 },
      { at: '2026-12-21 08:08:00', slug: 'b', engaged: 60_000, scroll: null },
    ]);

    const data = await getBreakdown(env.DB, 'example.com', '7d', null, now);
    expect(data.scroll).toEqual({
      bins: [
        { label: 'Under 25%', min_depth: 0, max_depth: 25, views: 2 },
        { label: '25–50%', min_depth: 25, max_depth: 50, views: 2 },
        { label: '50–75%', min_depth: 50, max_depth: 75, views: 2 },
        { label: '75–100%', min_depth: 75, max_depth: null, views: 2 },
      ],
      total: 8,
    });
    expect(data.engagement.total).toBe(7);
    expect(data.summary.avg_scroll_depth).toBeCloseTo((0 + 24 + 25 + 49 + 50 + 74 + 75 + 100) / 8);

    const pageA = await getBreakdown(env.DB, 'example.com', '7d', 'a', now);
    expect(pageA.scroll.total).toBe(4);
    expect(pageA.scroll.bins.map((b) => b.views)).toEqual([2, 2, 0, 0]);
    expect(pageA.pages[0].avg_scroll_depth).toBeCloseTo((0 + 24 + 25 + 49) / 4);
  });

  it('always returns all six bins', async () => {
    const { engagement } = await getBreakdown(env.DB, 'example.com', '7d', null, now);

    expect(engagement.bins.map((bin) => bin.views)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(engagement.total).toBe(0);
  });

  it('follows the page filter', async () => {
    await seed([
      { at: '2026-12-21 08:00:00', slug: 'a', engaged: 5000 },
      { at: '2026-12-21 09:00:00', slug: 'b', engaged: 5000 },
    ]);

    const data = await getBreakdown(env.DB, 'example.com', '7d', 'a', now);

    expect(data.engagement.total).toBe(1);
    expect(data.hours).toEqual([{ day: 0, hour: 8, views: 1 }]);
  });
});

describe('insights', () => {
  const now = new Date('2026-12-20T12:00:00Z');

  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
  });

  it('is an empty list for a new site', async () => {
    expect((await getBreakdown(env.DB, 'example.com', '7d', null, now)).insights).toEqual([]);
  });

  it('finds a fading page from the previous window’s top pages', async () => {
    await seed([
      ...Array.from({ length: 25 }, (_, i) => ({ at: '2026-12-10 09:00:00', hash: `p${i}`, slug: 'old-post' })),
      { at: '2026-12-19 09:00:00', hash: 'a', slug: 'home' },
    ]);

    const { insights } = await getBreakdown(env.DB, 'example.com', '7d', null, now);

    expect(insights).toEqual([
      {
        kind: 'fading_page',
        tone: 'bad',
        lead: 'Fading: /old-post/.',
        text: 'Views fell from 25 to 0.',
        page: 'old-post',
      },
    ]);
  });

  it('is part of the HTTP response', async () => {
    const data = await breakdown('site=example.com&period=7d');

    expect(data.insights).toEqual([]);
  });
});

describe('time zone', () => {
  const now = new Date('2026-12-20T22:00:00Z');

  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
    await env.DB.prepare(
      "INSERT INTO events (site, type, slug, path, referrer, source_group, visitor_hash, created_at) VALUES ('example.com', 'view', 'home', '/home/', 'direct', 'direct', 'a', '2026-12-20 20:00:00')",
    ).run();
  });

  it('puts an event in the viewer’s local day', async () => {
    const utc = await getBreakdown(env.DB, 'example.com', '7d', null, now, 0);
    const jakarta = await getBreakdown(env.DB, 'example.com', '7d', null, now, 420);

    expect(utc.tz_offset).toBe(0);
    expect(utc.series.points.filter((p) => p.views > 0).map((p) => p.bucket)).toEqual(['2026-12-20']);
    expect(jakarta.tz_offset).toBe(420);
    expect(jakarta.series.points.filter((p) => p.views > 0).map((p) => p.bucket)).toEqual(['2026-12-21']);
    expect(jakarta.series.points.at(-1)?.bucket).toBe('2026-12-21');
  });

  it('uses the offset for hour and month buckets', async () => {
    const hours = await getBreakdown(env.DB, 'example.com', '24h', null, now, 420);
    expect(hours.series.points.filter((p) => p.views > 0).map((p) => p.bucket)).toEqual(['2026-12-21 03:00']);

    const months = await getBreakdown(env.DB, 'example.com', '12mo', null, new Date('2026-12-31T20:00:00Z'), 420);
    expect(months.series.points.at(-1)).toMatchObject({ bucket: '2027-01', views: 0 });
  });

  it('accepts tz from the query and answers 400 for a bad value', async () => {
    for (const tz of ['841', '-721', '1.5', 'abc']) {
      const response = await call(
        new Request(`${BASE}/dashboard/api/breakdown?site=example.com&tz=${tz}`),
        devAccess(),
      );

      expect(response.status, tz).toBe(400);
      expect(await response.json()).toEqual({ error: 'Unknown time zone' });
    }

    const data = await breakdown('site=example.com&period=7d&tz=420');
    expect(data.tz_offset).toBe(420);
    expect((await breakdown('site=example.com&period=7d')).tz_offset).toBe(0);
  });

  it('puts tz in the cache key', () => {
    const utc = breakdownCacheKey(BASE, 'example.com', '7d', null, 0);
    const jakarta = breakdownCacheKey(BASE, 'example.com', '7d', null, 420);

    expect(utc.url).not.toBe(jakarta.url);
    expect(new URL(jakarta.url).searchParams.get('tz')).toBe('420');
  });
});

describe('after the v1 upgrade (AC9)', () => {
  it('ingests and reports on a database upgraded with every migration', async () => {
    await resetDb(schemaV1);
    await env.DB.prepare(
      "INSERT INTO events (site, type, slug, path, referrer, source_group, created_at) VALUES ('risanb.com', 'like', 'old', '/old/', 'direct', 'direct', datetime('now', '-1 hour'))",
    ).run();
    await runSql(migrationV2);
    await runSql(migrationV3);
    await runSql(migrationSites);
    await runSql(migrationNotifications);
    await runSql(migrationPublicStats);

    const response = await call(
      new Request(`${BASE}/api/v1/views`, {
        method: 'POST',
        headers: {
          Origin: 'https://risanb.com',
          'CF-Connecting-IP': '198.51.100.2',
          'User-Agent': 'Mozilla/5.0 Chrome/126',
        },
        body: JSON.stringify({ site: 'risanb.com', path: '/hello/' }),
      }),
    );
    expect(response.status).toBe(200);

    await purgeCachedBreakdown('site=risanb.com&period=24h');
    const data = await call(new Request(`${BASE}/dashboard/api/breakdown?site=risanb.com&period=24h`), devAccess());
    const { summary } = await data.json<Breakdown>();
    expect(summary).toMatchObject({ views: 1, visitors: 1, likes: 1 });
  });
});

it('names the filter that is wrong', async () => {
  const control = '%01';
  const wrong = {
    channel: ['nope', 'channel'],
    referrer: [control, 'referrer'],
    device: [control, 'device'],
    browser: [control, 'browser'],
    os: [control, 'operating system'],
    country: ['nope', 'country'],
    city: ['Jakarta', 'city'],
    excludePage: [control, 'page exclusion'],
    excludeChannel: ['nope', 'channel exclusion'],
    excludeReferrer: ['Google', 'referrer exclusion'],
    excludeDevice: [control, 'device exclusion'],
    excludeBrowser: [control, 'browser exclusion'],
    excludeOs: [control, 'operating system exclusion'],
    excludeCountry: ['nope', 'country exclusion'],
    excludeCity: ['Jakarta', 'city exclusion'],
  };
  for (const [filter, [value, name]] of Object.entries(wrong)) {
    const url = `${BASE}/dashboard/api/breakdown?site=example.com&${filter}=${value}`;
    const response = await call(new Request(url), devAccess());
    expect(response.status, filter).toBe(400);
    expect(await response.json(), filter).toEqual({ error: `Unknown ${name}` });
  }
});

describe('breakdown cache', () => {
  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
    await purgeCachedBreakdown('site=example.com&period=30d');
  });

  it('serves a repeated breakdown from the cache, still no-store for the browser', async () => {
    const url = `${BASE}/dashboard/api/breakdown?site=example.com&period=30d`;
    await seed([{ ago: HOUR, hash: 'a' }]);

    const first = await call(new Request(url), devAccess());
    expect(first.headers.get('Cache-Control')).toBe('no-store');
    expect((await first.json<Breakdown>()).summary.views).toBe(1);

    await seed([{ ago: HOUR, hash: 'b' }]);
    const second = await call(new Request(url), devAccess());
    expect(second.headers.get('Cache-Control')).toBe('no-store');
    expect(second.headers.get('X-Frame-Options')).toBe('DENY');
    expect((await second.json<Breakdown>()).summary.views).toBe(1);
  });

  it('keeps chart details live without replacing the cached report', async () => {
    const query = 'site=example.com&period=custom&from=2024-05-01&to=2024-05-02';
    const url = `${BASE}/dashboard/api/breakdown?${query}`;
    const details = async () => {
      const response = await call(new Request(url + '&bucket=2024-05-01'), devAccess());
      return response.json<BucketDetails>();
    };
    const view = { at: '2024-05-01 12:34:00' };
    await seed([view]);
    expect((await breakdown(query)).summary.views).toBe(1);
    expect((await details()).views).toBe(1);

    await seed([view]);
    expect((await details()).views).toBe(2);
    const cached = await call(new Request(url), devAccess());
    expect((await cached.json<Breakdown>()).summary.views).toBe(1);
  });

  it('puts a version in the cache key so a new JSON shape never meets an old entry', () => {
    const key = breakdownCacheKey(BASE, 'example.com', '7d', null);

    expect(BREAKDOWN_CACHE_VERSION).toBe('v17');
    expect(new URL(key.url).pathname).toBe(`/dashboard/api/breakdown/cache/${BREAKDOWN_CACHE_VERSION}`);
  });

  it('checks Access before the cache', async () => {
    const url = `${BASE}/dashboard/api/breakdown?site=example.com&period=30d`;
    await call(new Request(url), devAccess());

    expect((await call(new Request(url))).status).toBe(403);
  });

  it('never caches an error', async () => {
    const url = `${BASE}/dashboard/api/breakdown?site=later.com&period=30d`;
    await purgeCachedBreakdown('site=later.com&period=30d');
    expect((await call(new Request(url), devAccess())).status).toBe(404);

    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('later.com', 'Later', 'later.com')").run();
    expect((await call(new Request(url), devAccess())).status).toBe(200);
  });
});

describe('referrers recognized after their rows were stored', () => {
  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
  });

  it.each([
    // [referrer, stored channel, reported channel, name]
    ['chatgpt.com', 'social', 'ai', 'ChatGPT'], // version 1 matched "t.co" inside the name
    ['copilot.com', 'social', 'ai', 'Copilot'],
    ['notebooklm.google.com', 'search', 'ai', 'NotebookLM'],
    ['gemini.google.com', 'search', 'ai', 'Gemini'],
    ['mail.google.com', 'search', 'other', 'Gmail'],
    ['com.google.android.gm', 'search', 'other', 'Gmail'],
    ['com.google.android.gm', 'other', 'other', 'Gmail'],
    ['com.google.android.youtube', 'search', 'social', 'YouTube'],
    ['com.google.android.googlequicksearchbox', 'other', 'search', 'Google'],
    ['com.twitter.android', 'other', 'social', 'X'],
    ['com.reddit.frontpage', 'other', 'social', 'Reddit'],
    ['com.linkedin.android', 'other', 'social', 'LinkedIn'],
    ['com.facebook.katana', 'other', 'social', 'Facebook'],
    ['com.instagram.android', 'other', 'social', 'Instagram'],
    ['threads.com', 'other', 'social', 'Threads'],
    ['l.threads.com', 'other', 'social', 'Threads'],
    ['chat.mistral.ai', 'other', 'ai', 'Mistral'],
    ['meta.ai', 'other', 'ai', 'Meta AI'],
    ['google.co.id', 'search', 'search', 'Google'],
    ['notchatgpt.com', 'other', 'other', 'notchatgpt.com'],
  ] as const)('reports %s stored as %s under %s', async (referrer, stored, channel, name) => {
    await seed([{ ago: HOUR, hash: 'a', referrer, group: stored }]);

    const data = await breakdown('site=example.com&period=7d');
    expect(data.referrers).toEqual([{ name, channel, views: 1, previous_views: 0 }]);
    expect((await breakdown(`site=example.com&period=7d&channel=${channel}`)).summary.views).toBe(1);
    expect((await breakdown(`site=example.com&period=7d&excludeChannel=${channel}`)).summary.views).toBe(0);
  });

  it('moves only views tagged with an assistant host from campaigns, with their outbound clicks', async () => {
    const campaign = (source: string): Seed => ({
      ago: HOUR,
      hash: source,
      referrer: source,
      group: 'campaign',
      utm: [source, null, null],
    });
    await seed([
      campaign('chatgpt.com'),
      campaign('www.perplexity.ai'),
      campaign('newsletter/chat.chatgpt.com'),
      campaign('promo@news.claude.ai'),
      campaign('.chatgpt.com'),
      campaign('promo..chatgpt.com'),
      campaign('email-.chatgpt.com'),
      campaign('promo.a--b.chatgpt.com'),
      campaign('newsletter'),
      campaign('reddit.com'),
      { ago: HOUR, type: 'outbound', hash: null, referrer: 'chatgpt.com', group: 'campaign' },
    ]);

    const assistants = await breakdown('site=example.com&period=7d&channel=ai');
    const campaigns = await breakdown('site=example.com&period=7d&channel=campaign');
    expect(assistants.summary.views).toBe(3);
    expect(assistants.outbound).toHaveLength(1);
    expect(campaigns.summary.views).toBe(7);
    expect(campaigns.outbound).toEqual([]);
  });

  it('filters and excludes the Tor network', async () => {
    await seed([
      { ago: HOUR, hash: 'a', country: 'T1' },
      { ago: HOUR, hash: 'b', country: 'ID' },
    ]);

    expect((await breakdown('site=example.com&country=T1')).countries).toEqual([{ code: 'T1', views: 1 }]);
    expect((await breakdown('site=example.com&excludeCountry=T1')).countries).toEqual([{ code: 'ID', views: 1 }]);
  });
});

describe('GET /dashboard/api/live', () => {
  const live = (query: string, access = true) =>
    call(new Request(`${BASE}/dashboard/api/live?${query}`), access ? devAccess() : undefined);
  const count = async (query: string) => (await (await live(query)).json<{ live: number }>()).live;

  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
  });

  it('counts new visitors at once while the report is still cached', async () => {
    await seed([{ ago: MINUTE, hash: 'a' }, { ago: HOUR, hash: 'old' }]);
    const query = 'site=example.com&period=7d';
    const before = await breakdown(query);
    expect(await count(query)).toBe(1);

    await seed([{ ago: MINUTE, hash: 'b' }]);
    const cached = await call(new Request(`${BASE}/dashboard/api/breakdown?${query}`), devAccess());
    expect(await cached.json()).toEqual(before);
    expect(await count(query)).toBe(2);
    expect((await live(query)).headers.get('Cache-Control')).toBe('no-store');
  });

  it('follows the filters and the selected page', async () => {
    await seed([
      { ago: MINUTE, hash: 'a', slug: 'post', path: '/blog/post/', country: 'ID' },
      { ago: MINUTE, hash: 'b', slug: 'other', path: '/other/', country: 'ID' },
      { ago: MINUTE, hash: 'c', slug: 'other', path: '/other/', country: 'US' },
    ]);

    expect(await count('site=example.com')).toBe(3);
    expect(await count('site=example.com&country=ID')).toBe(2);
    expect(await count('site=example.com&page=post')).toBe(1);
    expect(await count('site=example.com&page=slug%3Aother')).toBe(2);
    expect(await count('site=example.com&page=%2Fblog%2Fpost')).toBe(1);
    expect(await count('site=example.com&page=other&country=ID')).toBe(1);
    expect(await count('site=example.com&page=nothing')).toBe(0);
  });

  it('selects the same page as the report for a pasted path', async () => {
    await seed([
      // Two addresses with one slug, and an address that had another slug before.
      { ago: MINUTE, hash: 'a', slug: 'post', path: '/blog/post/' },
      { ago: MINUTE, hash: 'b', slug: 'post', path: '/post/' },
      { ago: MINUTE, hash: 'd', slug: 'post', path: '/post/' },
      { ago: 2 * MINUTE, hash: 'c', slug: 'blog/post', path: '/blog/post/' },
    ]);
    const query = 'site=example.com&page=%2Fblog%2Fpost%2F';

    expect((await breakdown(query)).summary.visitors).toBe(3);
    expect(await count(query)).toBe(3);
  });

  it('refuses unknown sites, bad filters and visitors without Access', async () => {
    expect((await live('site=example.com&country=nope')).status).toBe(400);
    expect((await live('site=unknown.com')).status).toBe(404);
    expect((await live('site=example.com', false)).status).toBe(403);
  });
});
