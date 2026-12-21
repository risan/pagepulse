import { beforeEach, describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { call, devAccess, resetDb } from './helpers';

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
