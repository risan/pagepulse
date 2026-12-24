import { beforeEach, describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { getPublicStats, publicStatsPage } from '../src/public-page';
import { call, devAccess, resetDb } from './helpers';

const BASE = 'https://stats.example.com';
const NOW = new Date('2026-05-20T12:00:00Z');

interface View {
  slug?: string;
  path?: string;
  referrer?: string;
  group?: string;
  country?: string | null;
  city?: string;
  device?: string | null;
  at?: string;
  visitor?: string | null;
  type?: string;
  value?: number;
  site?: string;
  utm?: string;
}

async function add(count: number, view: View = {}): Promise<void> {
  const row = { slug: 'post', path: '/post/', referrer: 'direct', group: 'direct', country: 'US', city: 'Springfield', device: 'mobile', at: '2026-05-19 10:00:00', type: 'view', value: 1, site: 'example.com', ...view };
  await env.DB.batch(
    Array.from({ length: count }, (_, index) =>
      env.DB.prepare(
        `INSERT INTO events (site, type, slug, path, referrer, source_group, country, city, device, created_at, visitor_hash, value, utm_campaign)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`,
      ).bind(row.site, row.type, row.slug, row.path, row.referrer, row.group, row.country, row.city, row.device, row.at,
        view.visitor === undefined ? `${row.at.slice(0, 10)}-${row.slug}-${index}` : view.visitor, row.value, row.utm ?? null),
    ),
  );
}

function open(path: string, headers: Record<string, string> = {}): Promise<Response> {
  return call(new Request(`${BASE}${path}`, { headers }));
}

function change(body: object, access = true): Promise<Response> {
  const request = new Request(`${BASE}/dashboard/api/sites`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Origin: BASE },
    body: JSON.stringify({ id: 'example.com', ...body }),
  });
  return call(request, access ? devAccess() : undefined);
}

beforeEach(async () => {
  await resetDb();
  await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
  for (const period of ['7d', '30d', '12mo']) {
    await caches.default.delete(new Request(`${BASE}/dashboard/api/public/cache/v1?site=example.com&period=${period}`));
  }
});

describe('GET /public/:site', () => {
  it('is off until the owner switches it on, and off again at once', async () => {
    const off = await open('/public/example.com');
    const unknown = await open('/public/nobody.example');
    expect([off.status, unknown.status]).toEqual([404, 404]);
    const offText = await off.text();
    expect(offText).toBe(await unknown.text());
    expect(offText).not.toContain('Example');

    expect((await change({ public_stats: true }, false)).status).toBe(403);
    expect((await open('/public/example.com')).status).toBe(404);
    expect(await (await change({ public_stats: true })).json()).toMatchObject({ site: { public_stats: 1, popular: 0 } });
    const on = await open('/public/example.com/');
    expect(on.status).toBe(200);
    expect(on.headers.get('Cache-Control')).toBe('no-store');
    expect(on.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(on.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
    expect(await on.text()).toContain('Example statistics');

    await change({ public_stats: false });
    expect((await open('/public/example.com')).status).toBe(404);
  });

  it('changes only the setting that is sent, and refuses other values', async () => {
    await change({ public_stats: true });
    expect(await (await change({ name: 'New' })).json()).toMatchObject({ site: { name: 'New', public_stats: 1 } });
    expect(await (await change({ popular: true })).json()).toMatchObject({ site: { popular: 1, public_stats: 1 } });
    for (const value of ['true', 1, null]) {
      expect((await change({ public_stats: value })).status, String(value)).toBe(400);
    }
  });

  it('goes off when the site is removed, and stays off when it comes back', async () => {
    await change({ public_stats: true });
    const send = (method: string, body: object) =>
      call(
        new Request(`${BASE}/dashboard/api/sites`, { method, headers: { Origin: BASE }, body: JSON.stringify(body) }),
        devAccess(),
      );
    await send('DELETE', { id: 'example.com', domain: 'example.com' });
    expect((await open('/public/example.com')).status).toBe(404);
    expect(await (await send('POST', { domain: 'example.com' })).json()).toMatchObject({ site: { public_stats: 0 } });
    expect((await open('/public/example.com')).status).toBe(404);
  });

  it('shows 30 days first, and the period of the tab', async () => {
    await change({ public_stats: true });
    for (const [query, label] of [['', '30 days'], ['?period=7d', '7 days'], ['?period=12mo', '12 months'], ['?period=constructor', '30 days'], ['?period=all', '30 days']]) {
      expect(await (await open(`/public/example.com${query}`)).text(), query).toContain(`aria-current="page">${label}<`);
    }
  });

  it('reads the numbers from the cache, never the setting', async () => {
    await change({ public_stats: true });
    await add(6, { at: new Date().toISOString().slice(0, 19).replace('T', ' ') });
    const first = await (await open('/public/example.com')).text();
    await env.DB.prepare('DELETE FROM events').run();
    expect(await (await open('/public/example.com')).text()).toBe(first);
    await change({ public_stats: false });
    expect((await open('/public/example.com')).status).toBe(404);
  });

  it('refuses too many requests from one address', async () => {
    const keys: string[] = [];
    const EVENT_LIMITER = {
      limit: async ({ key }: { key: string }) => {
        keys.push(key);
        return { success: false };
      },
    } as unknown as RateLimit;
    const request = new Request(`${BASE}/public/example.com`, { headers: { 'CF-Connecting-IP': '192.0.2.1' } });
    expect((await call(request, undefined, { EVENT_LIMITER })).status).toBe(429);
    expect(keys).toEqual(['public:192.0.2.1']);
  });

  it('answers only this address', async () => {
    await change({ public_stats: true });
    for (const path of ['/public', '/public/', '/public/example.com/api', '/public//example.com']) {
      expect((await open(path)).status, path).toBe(404);
    }
  });
});

describe('What the page shows', () => {
  const stats = (period: '7d' | '30d' | '12mo' = '30d') => getPublicStats(env.DB, 'example.com', period, NOW);
  const html = async () => publicStatsPage({ name: 'Example', domain: 'example.com' }, '30d', await stats()).text();

  it('counts views, visitors, and likes of this site in whole UTC days', async () => {
    await add(5);
    await add(2, { at: '2026-05-20 00:00:00', visitor: 'same-person' });
    await add(1, { type: 'like', value: 3, visitor: 'liker' });
    await add(4, { type: 'click', slug: 'Open seller' });
    await add(9, { site: 'other.com' });
    await add(1, { at: '2026-04-20 23:59:59' });
    const result = await stats();
    expect(result).toMatchObject({ views: 7, visitors: 6, hashed_views: 7, likes: 3 });
    expect(result.points).toHaveLength(30);
    expect(result.points.slice(-2)).toEqual([
      { bucket: '2026-05-19', views: 5, visitors: 5 },
      { bucket: '2026-05-20', views: 2, visitors: 1 },
    ]);

    const year = await stats('12mo');
    expect(year).toMatchObject({ views: 8, visitors: 7 });
    expect(year.points).toHaveLength(12);
    expect(year.points[11]).toEqual({ bucket: '2026-05', views: 7, visitors: 6 });
  });

  it('never names a page, source, or country with fewer than 5 views', async () => {
    await add(5);
    await add(4, { slug: 'invite/jane', path: '/invite/jane/', country: 'IS', referrer: 'google.com', group: 'search' });
    const result = await stats();
    expect(result.pages).toEqual({ rows: [{ name: '/post/', path: '/post/', views: 5 }], other: 4 });
    expect(result.countries).toEqual({ rows: [{ name: 'US', views: 5 }], other: 4 });
    expect(result.sources).toEqual({ rows: [{ name: 'Direct', views: 5 }], other: 4 });
    const text = await html();
    expect(text).toContain('Other pages');
    expect(text).not.toMatch(/jane|Iceland|Google/);
  });

  it('names known websites only, and keeps cities, campaigns, and private hosts out', async () => {
    await add(6, { referrer: 'www.google.co.id', group: 'search' });
    await add(5, { referrer: 'chatgpt.com', group: 'social' });
    await add(7, { referrer: 'wiki.secret-company.example', group: 'other' });
    await add(8, { referrer: 'secret-newsletter', group: 'campaign', utm: 'secret-launch' });
    await add(9, { referrer: 'internal', group: 'internal' });
    expect((await stats()).sources).toEqual({
      rows: [
        { name: 'Campaigns', views: 8 },
        { name: 'Other websites', views: 7 },
        { name: 'Google', views: 6 },
        { name: 'ChatGPT', views: 5 },
      ],
      other: 0,
    });
    expect(await html()).not.toMatch(/secret|Springfield/);
  });

  it('shows the address of a page with its own ID, but only the ID when it has several addresses', async () => {
    await add(3, { slug: 'invite', path: '/invite/token-a/' });
    await add(3, { slug: 'invite', path: '/invite/token-b/' });
    await add(5, { slug: 'my-id', path: '/posts/hello/' });
    expect((await stats()).pages.rows).toEqual([
      { name: 'invite', views: 6 },
      { name: '/posts/hello/', path: '/posts/hello/', views: 5 },
    ]);
  });

  it('keeps ten rows and adds the rest to "Other"', async () => {
    for (let index = 0; index < 12; index += 1) {
      await add(5, { slug: `p${index}`, path: `/p${index}/`, visitor: null });
    }

    const { pages } = await stats();
    expect(pages.rows).toHaveLength(10);
    expect(pages.other).toBe(10);
  });

  it('writes stored text as text, never as HTML', async () => {
    await add(5, { slug: 'x"><script>alert(1)</script>', path: '/x"><script>alert(1)</script>', device: '<b>tv', country: '<i>' });
    const page = publicStatsPage({ name: '<img src=x>', domain: 'example.com' }, '30d', await stats());
    const text = await page.text();
    expect(text).not.toMatch(/<script|<img|<b>tv|<i>[^<]/i);
    expect(text).toContain('&lt;img src=x&gt; statistics');
  });

  it('says when visitors are not known for all views', async () => {
    await add(5, { visitor: null });
    expect(await html()).toContain('not known');
    await add(1, { visitor: 'new' });
    expect(await html()).toContain('or more');
  });

  it('works without any view', async () => {
    const text = await html();
    expect(text).toContain('No views in this period.');
    expect(text).not.toMatch(/NaN|Infinity|undefined/);
  });
});
