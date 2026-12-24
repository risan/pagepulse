import { beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:test';
import { call, devAccess, resetDb } from './helpers';
import { POPULAR_PAGES_SQL } from '../src/db';

const BASE = 'https://stats.example.com';
const ADMIN_ROUTES = [
  '/dashboard',
  '/dashboard/sites',
  '/dashboard/api/breakdown?site=example.com',
  '/dashboard/api/sites',
  '/dashboard/api/me',
];

function get(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`${BASE}${path}`, { headers });
}

function addSite(body: unknown, origin: string | null = BASE): Request {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (origin !== null) {
    headers.set('Origin', origin);
  }

  return new Request(`${BASE}/dashboard/api/sites`, { method: 'POST', headers, body: JSON.stringify(body) });
}

describe('A new install with an empty database', () => {
  beforeEach(async () => {
    await resetDb('SELECT 1;');
  });

  const objects = async () => {
    const { results } = await env.DB.prepare(
      "SELECT name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name",
    ).all();
    return results.map(({ name, sql }) => [name, String(sql).replace(/\s+/g, ' ')]);
  };

  it('gets its tables when the owner opens the dashboard, also in two tabs at once', async () => {
    const responses = await Promise.all([1, 2].map(() => call(get('/dashboard/api/sites'), devAccess())));
    for (const response of responses) {
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ sites: [] });
    }

    const created = await objects();
    await resetDb();
    expect(created).toEqual(await objects());
    expect(created).toHaveLength(9);
  });

  it('can add a site right after that', async () => {
    await call(get('/dashboard/api/sites'), devAccess());
    expect((await call(addSite({ domain: 'example.com' }), devAccess())).status).toBe(201);
  });

  it('does not change the database for anyone without Access', async () => {
    expect((await call(get('/dashboard/api/sites'))).status).toBe(403);
    expect(await objects()).toEqual([]);
  });

  it.each([
    ['GET', '/api/v1/stats?site=example.com&slug=a'],
    ['GET', '/api/v1/stats/batch?site=example.com&slugs=a'],
    ['GET', '/api/v1/popular?site=example.com'],
    ['GET', '/api/stats?site=example.com&slug=a'],
    ['POST', '/api/v1/views'],
    ['POST', '/api/v1/event'],
    ['POST', '/api/v1/engagement'],
    ['POST', '/api/v1/clicks'],
    ['POST', '/api/v1/outbound'],
    ['POST', '/api/v1/missing'],
    ['POST', '/api/v1/likes'],
    ['POST', '/api/views'],
    ['POST', '/api/likes'],
  ])('knows no site yet for %s %s', async (method, path) => {
    const body = method === 'POST' ? JSON.stringify({ site: 'example.com', path: '/a', slug: 'a' }) : undefined;
    const headers = { Origin: 'https://example.com', 'User-Agent': 'Mozilla/5.0 Firefox/140.0' };
    const response = await call(new Request(`${BASE}${path}`, { method, headers, body }));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Unknown site' });
    expect(await objects()).toEqual([]);
  });

  it('has no public statistics page yet', async () => {
    expect((await call(get('/public/example.com'))).status).toBe(404);
    expect(await objects()).toEqual([]);
  });

  it.each([
    ['of another app', 'CREATE TABLE customers (id INTEGER)'],
    ['without its sites table', 'CREATE TABLE page_stats (site TEXT, slug TEXT)'],
    ['of an older version', 'CREATE TABLE sites (id TEXT, name TEXT, domain TEXT)'],
  ])('leaves a database %s alone', async (_, sql) => {
    await env.DB.prepare(sql).run();
    const before = await objects();
    expect((await call(get('/dashboard/api/sites'), devAccess())).status).toBe(500);
    expect((await call(get('/public/example.com'))).status).toBe(500);
    expect(await objects()).toEqual(before);
  });
});

describe('Cloudflare Access gate (AC1)', () => {
  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
  });

  it.each(ADMIN_ROUTES)('%s is 403 without ctx.access, even with the Access email header', async (path) => {
    const plain = await call(get(path));
    const spoofed = await call(get(path, { 'Cf-Access-Authenticated-User-Email': 'owner@example.com' }));

    expect(plain.status).toBe(403);
    expect(spoofed.status).toBe(403);
    expect(spoofed.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(spoofed.headers.get('Cache-Control')).toBe('no-store');
  });

  it('explains how to set up Access on the HTML 403 page', async () => {
    const response = await call(get('/dashboard'));
    expect(response.headers.get('Content-Type')).toContain('text/html');
    const html = await response.text();
    expect(html).toContain('Cloudflare Access');
    expect(html).toContain('stats.example.com/dashboard');
    expect(html).toContain('50 users');
  });

  it('answers JSON 403 on admin API routes', async () => {
    const response = await call(get('/dashboard/api/sites'));
    expect(response.headers.get('Content-Type')).toContain('application/json');
    expect(await response.json()).toMatchObject({ error: expect.stringContaining('Cloudflare Access') });
  });

  it.each(ADMIN_ROUTES)('%s is 200 with ctx.access, without CORS, not cached', async (path) => {
    const response = await call(get(path), devAccess());

    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('rejects POST /dashboard/api/sites without ctx.access', async () => {
    expect((await call(addSite({ domain: 'new.com' }))).status).toBe(403);
    const row = await env.DB.prepare("SELECT id FROM sites WHERE id = 'new.com'").first();
    expect(row).toBeNull();
  });

  it('gives no CORS preflight on admin routes', async () => {
    const response = await call(new Request(`${BASE}/dashboard/api/sites`, { method: 'OPTIONS' }));
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});

describe('admin response headers', () => {
  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
  });

  it.each([
    ['dashboard HTML', '/dashboard', true],
    ['dashboard SPA route', '/dashboard/sites', true],
    ['403 page', '/dashboard', false],
    ['admin JSON', '/dashboard/api/sites', true],
    ['admin 403 JSON', '/dashboard/api/sites', false],
  ])('%s cannot be framed', async (_name, path, signedIn) => {
    const response = await call(get(path), signedIn ? devAccess() : undefined);

    expect(response.headers.get('X-Frame-Options')).toBe('DENY');
    expect(response.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
  });

  it('serves the dashboard with a tight Content-Security-Policy', async () => {
    const response = await call(get('/dashboard'), devAccess());
    const policy = response.headers.get('Content-Security-Policy') ?? '';

    for (const directive of [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "font-src 'self'",
      "connect-src 'self'",
      "base-uri 'none'",
      "form-action 'self'",
      "object-src 'none'",
    ]) {
      expect(policy).toContain(directive);
    }
  });
});

describe('Access audience pin (ACCESS_AUD)', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('accepts any Access application when ACCESS_AUD is not set', async () => {
    expect((await call(get('/dashboard/api/me'), devAccess())).status).toBe(200);
  });

  it('requires the matching audience when ACCESS_AUD is set', async () => {
    const wrong = await call(get('/dashboard/api/me'), devAccess(), { ACCESS_AUD: 'another-app' });
    expect(wrong.status).toBe(403);

    const page = await call(get('/dashboard'), devAccess(), { ACCESS_AUD: 'another-app' });
    expect(page.status).toBe(403);

    const right = await call(get('/dashboard/api/me'), devAccess(), { ACCESS_AUD: 'test-aud' });
    expect(right.status).toBe(200);
  });
});

describe('admin routes', () => {
  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
  });

  it('redirects / to /dashboard', async () => {
    const response = await call(get('/'));
    expect(response.status).toBe(302);
    expect(new URL(response.headers.get('Location') ?? '', BASE).pathname).toBe('/dashboard');
  });

  it('returns the signed-in email', async () => {
    const response = await call(get('/dashboard/api/me'), devAccess('me@example.com'));
    expect(await response.json()).toEqual({ email: 'me@example.com' });
  });

  it('lists sites', async () => {
    const response = await call(get('/dashboard/api/sites'), devAccess());
    const body = await response.json<{ sites: { id: string; name: string; domain: string; created_at: string }[] }>();
    expect(body.sites).toHaveLength(1);
    expect(body.sites[0]).toMatchObject({ id: 'example.com', name: 'Example', domain: 'example.com' });
  });

  it('adds a site from a cleaned domain (AC11)', async () => {
    const response = await call(addSite({ domain: ' https://www.My-Blog.dev/posts?x=1 ', name: 'My blog' }), devAccess());
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ site: { id: 'my-blog.dev', name: 'My blog', domain: 'my-blog.dev' } });

    const defaultName = await call(addSite({ domain: 'other.org' }), devAccess());
    expect(await defaultName.json()).toMatchObject({ site: { id: 'other.org', name: 'other.org' } });
  });

  it('rejects a bad domain with 400 (AC11)', async () => {
    for (const domain of ['', 'localhost', 'not a domain', '-bad.com', 'a..com', '<script>.com', 'x'.repeat(260) + '.com', 42]) {
      const response = await call(addSite({ domain }), devAccess());
      expect(response.status, String(domain)).toBe(400);
    }
  });

  it('rejects a duplicate with 409', async () => {
    expect((await call(addSite({ domain: 'example.com' }), devAccess())).status).toBe(409);
    expect((await call(addSite({ domain: 'www.example.com' }), devAccess())).status).toBe(409);
  });

  it('rejects a cross-origin add with 403 (AC11)', async () => {
    expect((await call(addSite({ domain: 'new.com' }, 'https://evil.com'), devAccess())).status).toBe(403);
    expect((await call(addSite({ domain: 'new.com' }, null), devAccess())).status).toBe(403);
    const row = await env.DB.prepare("SELECT id FROM sites WHERE id = 'new.com'").first();
    expect(row).toBeNull();
  });

  it('validates breakdown parameters', async () => {
    expect((await call(get('/dashboard/api/breakdown?site=example.com&period=7d'), devAccess())).status).toBe(200);
    expect((await call(get('/dashboard/api/breakdown?site=example.com&period=1d'), devAccess())).status).toBe(200);
    expect((await call(get('/dashboard/api/breakdown?site=example.com&period=all'), devAccess())).status).toBe(200);
    expect((await call(get('/dashboard/api/breakdown?site=example.com&channel=direct'), devAccess())).status).toBe(200);
    expect((await call(get('/dashboard/api/breakdown?site=example.com&referrer=Weekly%20Digest'), devAccess())).status).toBe(200);
    const campaignUrl = await call(
      get('/dashboard/api/breakdown?site=example.com&channel=campaign&referrer=https%3A%2F%2Fnewsletter.example%2Fweekly'),
      devAccess()
    );
    expect(campaignUrl.status).toBe(200);

    const campaignDomain = await call(
      get('/dashboard/api/breakdown?site=example.com&channel=campaign&referrer=news.ycombinator.com'),
      devAccess()
    );
    expect(campaignDomain.status).toBe(200);

    const combined = await call(
      get('/dashboard/api/breakdown?site=example.com&period=all&page=post&channel=social&referrer=Hacker%20News'),
      devAccess()
    );
    expect(combined.status).toBe(200);
    expect(await combined.json()).toMatchObject({
      period: 'all',
      page: 'post',
      previous: { views: 0 },
      series: { previous: [] },
    });
    expect((await call(get('/dashboard/api/breakdown?site=example.com&period=2y'), devAccess())).status).toBe(400);
    expect((await call(get('/dashboard/api/breakdown?site=example.com&channel=direct%20OR%201%3D1'), devAccess())).status).toBe(400);
    expect((await call(get('/dashboard/api/breakdown?site=example.com&referrer=https%3A%2F%2Fhost.example%2F'), devAccess())).status).toBe(400);
    expect((await call(get('/dashboard/api/breakdown'), devAccess())).status).toBe(400);
    expect((await call(get('/dashboard/api/breakdown?site=nope.com'), devAccess())).status).toBe(404);
  });

  it('removed the public site list and the token-protected breakdown', async () => {
    expect((await call(get('/api/v1/sites'))).status).toBe(404);
    const breakdown = await call(get('/api/v1/analytics/breakdown?site=example.com', { Authorization: 'Bearer x' }));
    expect(breakdown.status).toBe(404);
  });

  it('hides internal errors on admin routes', async () => {
    await env.DB.prepare('DROP TABLE sites').run();
    const response = await call(get('/dashboard/api/sites'), devAccess());
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Internal error' });
  });
});

describe('changing sites', () => {
  const HOUR = 60 * 60 * 1000;
  const send = (method: string, body: unknown, origin: string = BASE, access = true) =>
    call(
      new Request(`${BASE}/dashboard/api/sites`, {
        method,
        headers: { 'Content-Type': 'application/json', Origin: origin },
        body: JSON.stringify(body),
      }),
      access ? devAccess() : undefined
    );
  const view = (ago: number, site = 'example.com', type = 'view') =>
    env.DB.prepare(
      `INSERT INTO events (site, type, slug, path, source_group, visitor_hash, created_at)
      VALUES (?1, ?2, 'post', '/post/', 'direct', 'a', ?3)`
    )
      .bind(site, type, new Date(Date.now() - ago).toISOString().slice(0, 19).replace('T', ' '))
      .run();
  const collect = () =>
    call(
      new Request(`${BASE}/api/v1/views`, {
        method: 'POST',
        headers: { Origin: 'https://example.com', 'User-Agent': 'Mozilla/5.0 Chrome/126' },
        body: JSON.stringify({ site: 'example.com', path: '/post/' }),
      })
    );
  const siteIds = async () => {
    const body = await (await call(get('/dashboard/api/sites'), devAccess())).json<{ sites: { id: string }[] }>();
    return body.sites.map(({ id }) => id);
  };

  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare(
      "INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com'), ('old-id', 'Old', 'old.com')"
    ).run();
  });

  it('renames a site and switches its public list', async () => {
    const response = await send('PATCH', { id: 'example.com', name: ' My blog ', popular: true });
    expect(await response.json()).toMatchObject({ site: { id: 'example.com', name: 'My blog', popular: 1 } });

    expect((await send('PATCH', { id: 'example.com', name: '  ', popular: true })).status).toBe(400);
    expect((await send('PATCH', { id: 'example.com' })).status).toBe(400);
    expect((await send('PATCH', { id: 'example.com', name: 'x', popular: 'false' })).status).toBe(400);
    expect(await env.DB.prepare("SELECT name FROM sites WHERE id = 'example.com'").first()).toEqual({ name: 'My blog' });
    expect((await send('PATCH', { id: 'nope.com', name: 'x', popular: false })).status).toBe(404);
  });

  it('changes only what is sent, so a rename from an old tab never publishes the list again', async () => {
    await send('PATCH', { id: 'example.com', popular: true });
    await send('PATCH', { id: 'example.com', popular: false });
    const renamed = await send('PATCH', { id: 'example.com', name: 'New name' });
    expect(await renamed.json()).toMatchObject({ site: { name: 'New name', popular: 0 } });
    const listed = await send('PATCH', { id: 'example.com', popular: true });
    expect(await listed.json()).toMatchObject({ site: { name: 'New name', popular: 1 } });
  });

  it('changes nothing without Access or from another origin', async () => {
    const rename = { id: 'example.com', name: 'x', popular: true };
    const remove = { id: 'example.com', domain: 'example.com' };
    expect((await send('PATCH', rename, 'https://evil.com')).status).toBe(403);
    expect((await send('DELETE', remove, 'https://evil.com')).status).toBe(403);
    expect((await send('PATCH', rename, BASE, false)).status).toBe(403);
    expect((await send('DELETE', remove, BASE, false)).status).toBe(403);

    const row = await env.DB.prepare("SELECT name, popular, removed_at FROM sites WHERE id = 'example.com'").first();
    expect(row).toEqual({ name: 'Example', popular: 0, removed_at: null });
  });

  it('removes a site only when its domain is typed, and brings its data back when it is added again', async () => {
    const report = '/dashboard/api/breakdown?site=example.com&period=24h';
    expect((await collect()).status).toBe(200);
    await send('PATCH', { id: 'example.com', name: 'My blog', popular: true });
    expect((await call(get(report), devAccess())).status).toBe(200);

    expect((await send('DELETE', { id: 'example.com', domain: 'other.com' })).status).toBe(400);
    expect((await send('DELETE', { id: 'example.com' })).status).toBe(400);
    expect(await siteIds()).toContain('example.com');

    expect((await send('DELETE', { id: 'example.com', domain: 'Example.com' })).status).toBe(200);
    expect(await siteIds()).toEqual(['old-id']);
    expect((await collect()).status).toBe(400);
    expect((await call(get('/api/v1/stats?site=example.com&slug=post'))).status).toBe(400);
    expect((await call(get(report), devAccess())).status).toBe(404);
    expect((await send('PATCH', { id: 'example.com', name: 'x', popular: true })).status).toBe(404);

    const added = await call(addSite({ domain: 'example.com' }), devAccess());
    expect(added.status).toBe(201);
    expect(await added.json()).toMatchObject({ site: { id: 'example.com', name: 'My blog', popular: 0 } });
    expect(await (await call(get('/api/v1/stats?site=example.com&slug=post'))).json()).toMatchObject({ views: 1 });
    const restored = await call(get('/dashboard/api/breakdown?site=example.com&period=30d'), devAccess());
    expect(await restored.json()).toMatchObject({ summary: { views: 1 }, pages: [{ slug: 'post' }] });
  });

  it('keeps the id of a removed site whose id is not its domain', async () => {
    await send('DELETE', { id: 'old-id', domain: 'old.com' });
    const added = await call(addSite({ domain: 'old.com', name: 'New name' }), devAccess());
    expect(await added.json()).toMatchObject({ site: { id: 'old-id', name: 'New name', domain: 'old.com' } });
    expect((await call(addSite({ domain: 'old.com' }), devAccess())).status).toBe(409);
  });

  it('restores by domain only, one site for each domain', async () => {
    await env.DB.prepare(
      `INSERT INTO sites (id, name, domain, created_at, removed_at) VALUES
      ('moved.com', 'Moved', 'other.com', '2026-01-01', '2026-02-01'),
      ('twin-a', 'Twin A', 'www.twin.com', '2026-01-01', '2026-02-01'),
      ('twin-b', 'Twin B', 'twin.com', '2026-01-02', '2026-02-01')`
    ).run();

    expect((await call(addSite({ domain: 'moved.com' }), devAccess())).status).toBe(409);
    const answers = await Promise.all(
      Array.from({ length: 4 }, () => call(addSite({ domain: 'twin.com' }), devAccess()))
    );
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409, 409, 409]);
    expect((await siteIds()).sort()).toEqual(['example.com', 'old-id', 'twin-a']);
  });

  it('changes the site with that id, never one that only has it as its domain', async () => {
    await env.DB.prepare(
      "INSERT INTO sites (id, name, domain) VALUES ('other', 'Other', 'old-id'), ('caps', 'Caps', 'Caps.com')"
    ).run();
    await send('PATCH', { id: 'old-id', name: 'Renamed' });
    await send('DELETE', { id: 'old-id', domain: 'old.com' });
    expect((await send('PATCH', { id: 'old-id', name: 'Wrong' })).status).toBe(404);
    const { results } = await env.DB.prepare("SELECT name FROM sites WHERE id IN ('old-id', 'other') ORDER BY id").all();
    expect(results).toEqual([{ name: 'Renamed' }, { name: 'Other' }]);
    expect((await call(addSite({ domain: 'caps.com' }), devAccess())).status).toBe(409);
  });

  it('needs the stored domain typed, also when it is no normal domain', async () => {
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('odd', 'Odd', 'My_Site.xn--p1ai')").run();
    for (const domain of [undefined, null, '', 'nonsense', 'example.com']) {
      expect((await send('DELETE', { id: 'odd', domain })).status, String(domain)).toBe(400);
    }

    expect((await send('DELETE', { id: 'odd', domain: ' my_site.xn--p1ai ' })).status).toBe(200);
  });

  it('reports the last view and the views of 24 hours for each site', async () => {
    await view(2 * HOUR);
    await view(23 * HOUR);
    await view(25 * HOUR);
    await view(HOUR, 'example.com', 'like');
    await view(HOUR, 'old-id', 'like');
    await view(-48 * HOUR);
    await view(-48 * HOUR, 'old-id');

    const response = await call(get('/dashboard/api/sites/activity'), devAccess());
    const { activity } = await response.json<{ activity: { id: string; last_view: string | null; views_24h: number }[] }>();
    activity.sort((a, b) => a.id.localeCompare(b.id));
    expect(activity).toEqual([
      { id: 'example.com', last_view: expect.any(String), views_24h: 2 },
      { id: 'old-id', last_view: null, views_24h: 0 },
    ]);
    const age = Date.now() - Date.parse(activity[0].last_view!.replace(' ', 'T') + 'Z');
    expect(Math.round(age / HOUR)).toBe(2);
    expect((await call(get('/dashboard/api/sites/activity'))).status).toBe(403);
  });

  describe('GET /api/v1/popular', () => {
    const popular = async (query = '') => {
      const response = await call(get(`/api/v1/popular?site=example.com${query}`));
      return { status: response.status, headers: response.headers, body: await response.json<Record<string, unknown>>() };
    };
    const slugs = async (query = '') => ((await popular(query)).body.pages as { slug: string }[]).map(({ slug }) => slug);
    const setPopular = (value: boolean) => send('PATCH', { id: 'example.com', name: 'Example', popular: value });

    beforeEach(async () => {
      await caches.default.delete(
        new Request(`${BASE}/dashboard/api/popular/cache/v1?site=example.com&prefix=`)
      );
      await env.DB.prepare(
        `INSERT INTO page_stats (site, slug, views, likes) VALUES
        ('example.com', 'posts/a_b', 5, 1), ('example.com', 'posts/axb', 9, 0), ('example.com', 'index', 20, 0),
        ('example.com', 'posts/c', 5, 3), ('old-id', 'secret', 99, 0)`
      ).run();
    });

    it('is off until the owner switches it on', async () => {
      const refused = await popular();
      expect(refused.status).toBe(403);
      expect(refused.headers.get('Cache-Control')).toBe('no-store');
      await setPopular(true);
      const { status, headers, body } = await popular();
      expect(status).toBe(200);
      expect(headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(headers.get('Cache-Control')).toBe('no-store');
      expect(body).toEqual({
        site: 'example.com',
        pages: [
          { slug: 'index', views: 20, likes: 0 },
          { slug: 'posts/axb', views: 9, likes: 0 },
          { slug: 'posts/c', views: 5, likes: 3 },
          { slug: 'posts/a_b', views: 5, likes: 1 },
        ],
      });
    });

    it('filters by an exact prefix and limits the number of pages', async () => {
      await setPopular(true);
      expect(await slugs('&prefix=/posts/')).toEqual(['posts/axb', 'posts/c', 'posts/a_b']);
      expect(await slugs('&prefix=posts/a_')).toEqual(['posts/a_b']);
      expect(await slugs('&limit=1')).toEqual(['index']);
      expect(await slugs('&limit=-3')).toHaveLength(1);
      expect(await slugs('&limit=abc')).toHaveLength(4);
    });

    it('returns 10 pages by default and 100 at most, and finds ids that start with a slash', async () => {
      await setPopular(true);
      await env.DB.prepare(
        `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 120)
        INSERT INTO page_stats (site, slug, views) SELECT 'example.com', '/many/' || i, i FROM n`
      ).run();

      expect(await slugs('&prefix=many/')).toHaveLength(10);
      expect(await slugs('&prefix=/many/&limit=1000')).toHaveLength(100);
      expect(await slugs('&prefix=/many/120')).toEqual(['/many/120']);
      expect(await slugs('&prefix=man')).toHaveLength(10);
      expect(await slugs('&prefix=zz')).toEqual([]);
      const { results } = await env.DB.prepare(`EXPLAIN QUERY PLAN ${POPULAR_PAGES_SQL}`)
        .bind('example.com', 'many/', 100)
        .all<{ detail: string }>();
      const searches = results.filter(({ detail }) => detail.startsWith('SEARCH page_stats'));
      expect(searches).toHaveLength(2);
      expect(searches.every(({ detail }) => detail.includes('site=? AND slug>? AND slug<?'))).toBe(true);
    });

    it('limits how often one address may ask, and never lets a failure be cached', async () => {
      await setPopular(true);
      const limit = vi.spyOn(env.EVENT_LIMITER, 'limit').mockResolvedValue({ success: false });
      const refused = await popular();
      limit.mockRejectedValue(new Error('down'));
      const failed = await popular();
      limit.mockRestore();
      expect([refused.status, failed.status]).toEqual([429, 500]);
      expect([refused, failed].map(({ headers }) => headers.get('Cache-Control'))).toEqual(['no-store', 'no-store']);
    });

    it('caches the list, but never past switching it off or removing the site', async () => {
      await setPopular(true);
      expect(await slugs()).toHaveLength(4);
      await env.DB.prepare("DELETE FROM page_stats WHERE slug = 'index'").run();
      expect(await slugs()).toHaveLength(4);
      expect(await slugs('&limit=1')).toEqual(['index']);

      await setPopular(false);
      expect((await popular()).status).toBe(403);
      await setPopular(true);
      await send('DELETE', { id: 'example.com', domain: 'example.com' });
      expect((await popular()).status).toBe(400);
      await call(addSite({ domain: 'example.com' }), devAccess());
      expect((await popular()).status).toBe(403);
    });
  });
});
