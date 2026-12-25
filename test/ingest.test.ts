import { beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:test';
import { loadDailySalt } from '../src/db';
import { call, resetDb } from './helpers';

const BASE = 'https://stats.example.com';
const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0';

interface PostOptions {
  ip?: string;
  ua?: string;
  origin?: string | null;
  raw?: string;
}

let ipCounter = 0;
function freshIp(): string {
  ipCounter += 1;
  return `203.0.113.${ipCounter}`;
}

function post(path: string, body: unknown, options: PostOptions = {}): Promise<Response> {
  const headers = new Headers({ 'Content-Type': 'text/plain;charset=UTF-8' });
  headers.set('CF-Connecting-IP', options.ip ?? '198.51.100.7');
  headers.set('User-Agent', options.ua ?? CHROME);
  if (options.origin !== null) {
    headers.set('Origin', options.origin ?? 'https://example.com');
  }

  return call(
    new Request(`${BASE}${path}`, {
      method: 'POST',
      headers,
      body: options.raw ?? JSON.stringify(body),
    })
  );
}

async function pageStat(slug: string, site: string = 'example.com') {
  return env.DB.prepare('SELECT views, likes FROM page_stats WHERE site = ?1 AND slug = ?2').bind(site, slug).first();
}

async function events() {
  const { results } = await env.DB.prepare('SELECT * FROM events ORDER BY id').all<Record<string, unknown>>();
  return results;
}

it('answers the health check', async () => {
  const response = await call(new Request(`${BASE}/api/v1/health`));
  expect(await response.json()).toMatchObject({ status: 'ok' });
});

describe('POST /api/v1/views', () => {
  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
  });

  // Older name. Ad blockers block it (it looks like other trackers' /api/event), so the tracker uses /api/v1/views.
  it('still accepts the old /api/v1/event name', async () => {
    const response = await post('/api/v1/event', { site: 'example.com', path: '/blog/alias/' });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, views: 1 });
  });

  it('records a page view sent as text/plain JSON', async () => {
    const response = await post('/api/v1/views', { site: 'example.com', path: '/blog/hello/' });
    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');

    const body = await response.json<{ ok: boolean; id: number; views: number; likes: number }>();
    expect(body).toMatchObject({ ok: true, views: 1, likes: 0 });
    expect(typeof body.id).toBe('number');

    const [row] = await events();
    expect(row).toMatchObject({
      id: body.id,
      site: 'example.com',
      type: 'view',
      slug: 'blog/hello',
      path: '/blog/hello/',
      value: 1,
      browser: 'Chrome',
      os: 'Windows',
      device: 'desktop',
      referrer: 'direct',
      source_group: 'direct',
    });
    expect(row.visitor_hash).toMatch(/^[0-9a-f]{16}$/);
  });

  it('adds one view per visitor to the counter when the views arrive together', async () => {
    const view = (ip: string) => post('/api/v1/views', { site: 'example.com', path: '/post/' }, { ip });
    const [first, second] = [freshIp(), freshIp()];
    const responses = await Promise.all([first, second, first, second, first, first].map(view));
    const bodies = await Promise.all(responses.map((response) => response.json<{ id: number; views: number }>()));

    expect(responses.every(({ status }) => status === 200)).toBe(true);
    expect(new Set(bodies.map(({ id }) => id)).size).toBe(6);
    expect(bodies.every(({ views }) => views === 1 || views === 2)).toBe(true);
    expect(await events()).toHaveLength(6);
    expect(await pageStat('post')).toEqual({ views: 2, likes: 0 });
  });

  it('adds the same visitor to the counter again on another page and on the next UTC day', async () => {
    const ip = freshIp();
    const view = async (path: string) => {
      const response = await post('/api/v1/views', { site: 'example.com', path }, { ip });
      return (await response.json<{ views: number }>()).views;
    };

    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2030-01-01T12:00:00Z') });
    try {
      expect(await view('/post/')).toBe(1);
      expect(await view('/post/')).toBe(1);
      expect(await view('/other/')).toBe(1);
      vi.setSystemTime(new Date('2030-01-02T00:00:01Z'));
      expect(await view('/post/')).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects invalid JSON, a missing site, an unknown site, and a missing path', async () => {
    expect((await post('/api/v1/views', null, { raw: '{oops' })).status).toBe(400);
    expect((await post('/api/v1/views', { path: '/a' })).status).toBe(400);
    expect((await post('/api/v1/views', { site: 'nope.com', path: '/a' })).status).toBe(400);
    expect((await post('/api/v1/views', { site: 'example.com' })).status).toBe(400);
    expect((await post('/api/v1/views', { site: 'example.com', path: 'no-slash' })).status).toBe(400);
    expect(await events()).toHaveLength(0);
  });

  it('rejects an oversized body with 413', async () => {
    const response = await post('/api/v1/views', { site: 'example.com', path: '/a', referrer: 'x'.repeat(20_000) });
    expect(response.status).toBe(413);
    expect(await events()).toHaveLength(0);
  });

  it('rejects a declared Content-Length over 8 KB before reading the body', async () => {
    const request = new Request(`${BASE}/api/v1/views`, {
      method: 'POST',
      headers: { 'Content-Length': '9000', Origin: 'https://example.com', 'User-Agent': CHROME },
      body: JSON.stringify({ site: 'example.com', path: '/a' }),
    });
    const response = await call(request);

    expect(response.status).toBe(413);
    expect(request.bodyUsed).toBe(false);
  });

  it('stops reading a streamed body without Content-Length once it passes 8 KB', async () => {
    let pulls = 0;
    const chunk = new TextEncoder().encode('x'.repeat(1024));
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        if (pulls > 100) {
          controller.close();
          return;
        }

        controller.enqueue(chunk);
      },
    });
    const request = new Request(`${BASE}/api/v1/views`, {
      method: 'POST',
      headers: { Origin: 'https://example.com', 'User-Agent': CHROME },
      body,
    });
    const response = await call(request);

    expect(response.status).toBe(413);
    expect(pulls).toBeLessThan(20);
  });

  it('answers 400, not 500, when the body stream fails (client hung up)', async () => {
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error('client hung up'));
      },
    });
    const request = new Request(`${BASE}/api/v1/views`, {
      method: 'POST',
      headers: { Origin: 'https://example.com', 'User-Agent': CHROME },
      body,
    });
    const response = await call(request);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Invalid JSON body' });
  });

    it('requires an Origin that matches the site domain (AC8)', async () => {
    const payload = { site: 'example.com', path: '/a' };

    const missing = await post('/api/v1/views', payload, { origin: null });
    expect(missing.status).toBe(403);
    expect(await missing.json()).toEqual({ error: 'Origin not allowed' });

    expect((await post('/api/v1/views', payload, { origin: 'https://evil.com' })).status).toBe(403);
    expect((await post('/api/v1/views', payload, { origin: 'https://evil-example.com' })).status).toBe(403);
    expect((await post('/api/v1/views', payload, { origin: 'https://blog.example.com' })).status).toBe(403);
    expect((await post('/api/v1/likes', { site: 'example.com', slug: 'a' }, { origin: 'https://evil.com' })).status).toBe(403);
    expect(
      (await post('/api/v1/engagement', { site: 'example.com', id: 1, engaged_ms: 5 }, { origin: null })).status
    ).toBe(403);
    expect(await events()).toHaveLength(0);

    expect((await post('/api/v1/views', payload, { origin: 'https://www.example.com' })).status).toBe(200);
    expect((await post('/api/v1/views', payload, { origin: 'https://example.com' })).status).toBe(200);
  });

  it('counts the public view counter once per visitor per day (AC6)', async () => {
    const payload = { site: 'example.com', path: '/post/' };
    const first = await post('/api/v1/views', payload);
    const second = await post('/api/v1/views', payload);

    expect(await first.json()).toMatchObject({ views: 1 });
    expect(await second.json()).toMatchObject({ views: 1 });
    const rows = await events();
    expect(rows).toHaveLength(2);
    expect(rows[0].visitor_hash).toBe(rows[1].visitor_hash);
    expect(await pageStat('post')).toEqual({ views: 1, likes: 0 });

    await post('/api/v1/views', payload, { ua: FIREFOX });
    expect(await pageStat('post')).toEqual({ views: 2, likes: 0 });
  });

  it('cleans the path and derives the slug', async () => {
    await post('/api/v1/views', { site: 'example.com', path: '/blog/Post?utm=x#top' });
    await post('/api/v1/views', { site: 'example.com', path: '/' });
    await post('/api/v1/views', { site: 'example.com', path: '/x', slug: 'Custom-Slug' });
    await post('/api/v1/views', { site: 'example.com', path: '/a\u0000b' });

    const rows = await events();
    expect(rows.map((r) => [r.path, r.slug])).toEqual([
      ['/blog/Post', 'blog/post'],
      ['/', 'index'],
      ['/x', 'custom-slug'],
      ['/ab', 'ab'],
    ]);
  });

  it('writes nothing for bots and prefetches', async () => {
    const bot = await post('/api/v1/views', { site: 'example.com', path: '/a' }, { ua: 'Mozilla/5.0 (compatible; Googlebot/2.1)' });
    expect(await bot.json()).toEqual({ ok: true, id: null, views: 0, likes: 0, ignored: 'bot' });

    const lighthouse = await post('/api/v1/views', { site: 'example.com', path: '/a' }, { ua: `${CHROME} Chrome-Lighthouse` });
    expect(await lighthouse.json()).toMatchObject({ ignored: 'bot' });
    expect(await events()).toHaveLength(0);
  });

  it('writes nothing for crawlers that use the name of a browser and say who they are', async () => {
    const phone =
      'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
    for (const ua of [
      `${phone} (compatible; GoogleOther)`,
      `${phone} (compatible; Google-InspectionTool/1.0)`,
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GoogleOther) Chrome/126.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Linux; Android 11; Pixel 2; DuplexWeb-Google/1.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/86.0.4240.193 Mobile Safari/537.36',
      `${CHROME} Google Favicon`,
      `${CHROME} (compatible; meta-webindexer/1.1)`,
      `${phone} GoogleOther`,
      'GoogleOther-Image/1.0',
      'meta-externalagent/1.1',
      'meta-webindexer/1.1',
      'ChatGPT-User/1.0',
      `${CHROME} ExampleScan/1.0 (+https://example.com/scan)`,
    ]) {
      const response = await post('/api/v1/views', { site: 'example.com', path: '/a/' }, { ua });
      expect(await response.json(), ua).toMatchObject({ id: null, ignored: 'bot' });
    }

    expect(await events()).toHaveLength(0);
  });

  it('keeps the counters and missing pages as they are for a crawler, but counts its like', async () => {
    const ua = `${CHROME} (compatible; GoogleOther)`;
    const page = { site: 'example.com', path: '/a/' };
    await post('/api/v1/views', page);
    await post('/api/v1/likes', page);

    const view = await post('/api/v1/views', page, { ua });
    expect(await view.json()).toEqual({ ok: true, id: null, views: 1, likes: 1, ignored: 'bot' });
    expect((await post('/api/v1/missing', { site: 'example.com', path: '/gone/' }, { ua })).status).toBe(204);
    expect(await events()).toHaveLength(2);

    expect(await (await post('/api/v1/likes', page, { ua })).json()).toMatchObject({ views: 1, likes: 2 });
    expect((await events()).map(({ type }) => type)).toEqual(['view', 'like', 'like']);
  });

  it('records views from browsers and apps with similar names', async () => {
    const agents = [
      'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/320.0.0 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (Linux; Android 14; Google Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/146.0.0.0 Mobile Safari/537.36 MetaIAB Facebook',
      'Mozilla/5.0 (compatible; MSIE 10.0; Windows NT 6.2; Trident/6.0)',
      `${CHROME} news-user/2.1`,
      `${CHROME} news-googleplay/1.0`,
      `${CHROME} google-reader-app/3.0`,
    ];
    for (const ua of agents) {
      const response = await post('/api/v1/views', { site: 'example.com', path: '/a/' }, { ua });
      expect(await response.json(), ua).not.toHaveProperty('ignored');
    }

    expect(await events()).toHaveLength(agents.length);
  });

  it('credits a tagged assistant link without a referrer to AI assistants', async () => {
    await post('/api/v1/views', { site: 'example.com', path: '/a/', utm_source: 'chatgpt.com' });

    expect((await events())[0]).toMatchObject({ referrer: 'chatgpt.com', source_group: 'ai', utm_source: 'chatgpt.com' });
  });

  it('stores the country and city, but no region, time zone or data center', async () => {
    for (const path of ['/api/v1/views', '/api/v1/likes']) {
      await call(
        new Request(`${BASE}${path}`, {
          method: 'POST',
          headers: { Origin: 'https://example.com', 'User-Agent': CHROME, 'CF-Connecting-IP': freshIp() },
          body: JSON.stringify({ site: 'example.com', path: '/a/' }),
          cf: { country: 'ID', city: 'Jakarta', region: 'Jakarta', timezone: 'Asia/Jakarta', colo: 'CGK' },
        }),
      );
    }

    const rows = await events();
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row).toMatchObject({ country: 'ID', city: 'Jakarta', region: null, timezone: null, colo: null });
    }
  });

  it('records a view from a Cubot phone', async () => {
    const ua =
      'Mozilla/5.0 (Linux; Android 13; CUBOT P80) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
    await post('/api/v1/views', { site: 'example.com', path: '/a/' }, { ua });
    for (const bot of ['ExampleBot/1.0', 'SecuBot/1.0', 'Mozilla/5.0 (compatible; Cubot/1.0)']) {
      const response = await post('/api/v1/views', { site: 'example.com', path: '/a/' }, { ua: bot });
      expect(await response.json(), bot).toMatchObject({ ignored: 'bot' });
    }

    expect(await events()).toMatchObject([{ device: 'mobile', os: 'Android' }]);
  });

  it('stores UTM tags and treats a tagged direct visit as a campaign (AC4)', async () => {
    await post('/api/v1/views', {
      site: 'example.com',
      path: '/a',
      utm_source: ' Newsletter ',
      utm_medium: 'Email',
      utm_campaign: 'Launch',
    });
    await post('/api/v1/views', { site: 'example.com', path: '/a', ref: 'producthunt' });
    await post('/api/v1/views', {
      site: 'example.com',
      path: '/a',
      referrer: 'https://www.google.com/',
      utm_source: 'ads',
    });
    await post('/api/v1/views', { site: 'example.com', path: '/b', referrer: 'https://example.com/a', utm_source: '' });

    const rows = await events();
    expect(rows.map((r) => [r.referrer, r.source_group, r.utm_source, r.utm_medium, r.utm_campaign])).toEqual([
      ['newsletter', 'campaign', 'newsletter', 'email', 'launch'],
      ['producthunt', 'campaign', 'producthunt', null, null],
      ['google.com', 'search', 'ads', null, null],
      ['internal', 'internal', null, null, null],
    ]);
  });

  it('hides internal error messages behind a generic 500', async () => {
    await env.DB.prepare('DROP TABLE events').run();
    const response = await post('/api/v1/views', { site: 'example.com', path: '/a' });

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Internal error' });
  });

  it('answers CORS preflight for public routes', async () => {
    const response = await call(new Request(`${BASE}/api/v1/views`, { method: 'OPTIONS' }));
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Access-Control-Allow-Headers')).toBe('Content-Type');
  });
});

describe('POST /api/v1/likes', () => {
  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
  });

  it('stores the like count on the event (AC5)', async () => {
    const response = await post('/api/v1/likes', { site: 'example.com', slug: 'post', count: 5 });
    expect(await response.json()).toEqual({ ok: true, views: 0, likes: 5 });

    const [row] = await events();
    expect(row).toMatchObject({ type: 'like', slug: 'post', path: '/post/', value: 5, source_group: 'direct' });
    expect(row.visitor_hash).toMatch(/^[0-9a-f]{16}$/);
  });

  it('gives one visitor 10 likes per page and day, and answers with the totals after that', async () => {
    const ip = freshIp();
    const like = async (count: number, extra: Record<string, unknown> = {}, from = ip) => {
      const response = await post('/api/v1/likes', { site: 'example.com', path: '/post/', count, ...extra }, { ip: from });
      expect(response.status).toBe(200);
      const { views, likes } = await response.json<{ views: number; likes: number }>();
      return [views, likes];
    };

    // Views have the same visitor hash and must not use up likes.
    await post('/api/v1/views', { site: 'example.com', path: '/post/' }, { ip });
    await post('/api/v1/views', { site: 'example.com', path: '/post/' }, { ip });

    expect(await like(7)).toEqual([1, 7]);
    expect(await like(7)).toEqual([1, 10]);
    expect(await like(1)).toEqual([1, 10]);
    expect(await like(2, { path: '/other/' })).toEqual([0, 2]);
    expect(await like(4, {}, freshIp())).toEqual([1, 14]);
    expect((await events()).filter((row) => row.type === 'like').map((row) => row.value)).toEqual([7, 3, 2, 4]);
    expect(await pageStat('post')).toEqual({ views: 1, likes: 14 });
  });

  it('keeps the limit when requests arrive together', async () => {
    const ip = freshIp();
    const responses = await Promise.all(
      Array.from({ length: 12 }, () => post('/api/v1/likes', { site: 'example.com', slug: 'post', count: 3 }, { ip })),
    );
    const bodies = await Promise.all(responses.map((response) => response.json<{ views: number; likes: number }>()));

    expect(bodies.every(({ views }) => views === 0)).toBe(true);
    expect(responses.every(({ status }) => status === 200)).toBe(true);
    expect(bodies.map(({ likes }) => likes).sort((a, b) => a - b)).toEqual([3, 6, 9, ...Array(9).fill(10)]);
    expect((await events()).map((row) => row.value)).toEqual([3, 3, 3, 1]);
    expect(await pageStat('post')).toEqual({ views: 0, likes: 10 });
  });

  it('gives the same visitor new likes on the next UTC day', async () => {
    const ip = freshIp();
    const like = async () => {
      const response = await post('/api/v1/likes', { site: 'example.com', slug: 'post', count: 10 }, { ip });
      return (await response.json<{ likes: number }>()).likes;
    };

    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2030-01-01T12:00:00Z') });
    try {
      expect(await like()).toBe(10);
      expect(await like()).toBe(10);
      vi.setSystemTime(new Date('2030-01-02T00:00:01Z'));
      expect(await like()).toBe(20);
    } finally {
      vi.useRealTimers();
    }
  });

  it('counts one like when the count is not a number', async () => {
    for (const count of [{ toString: null }, [{ toString: null }], 'many', null, true]) {
      const response = await post('/api/v1/likes', { site: 'example.com', slug: 'post', count }, { ip: freshIp() });
      expect(response.status, JSON.stringify(count)).toBe(200);
    }

    expect(await pageStat('post')).toEqual({ views: 0, likes: 5 });
  });

  it('clamps the count to 1..10 and derives the slug from the path', async () => {
    await post('/api/v1/likes', { site: 'example.com', path: '/post/', count: 50 }, { ip: freshIp() });
    await post('/api/v1/likes', { site: 'example.com', path: '/post/', count: -3 }, { ip: freshIp() });
    expect(await pageStat('post')).toEqual({ views: 0, likes: 11 });
    expect((await post('/api/v1/likes', { site: 'example.com' })).status).toBe(400);
  });

  it('rate limits likes per IP', async () => {
    const ip = freshIp();
    const statuses: number[] = [];
    for (let i = 0; i < 31; i++) {
      const response = await post('/api/v1/likes', { site: 'example.com', slug: 'post' }, { ip });
      statuses.push(response.status);
    }

    expect(statuses.slice(0, 30).every((s) => s === 200)).toBe(true);
    expect(statuses[30]).toBe(429);
  });
});

describe('POST /api/v1/engagement', () => {
  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
  });

  it('stores a missing page with what linked to it, and ignores bots', async () => {
    const send = (body: Record<string, unknown>, options = {}) =>
      post('/api/v1/missing', { site: 'example.com', ...body }, options);
    expect((await send({ path: '/gone/?q=1', referrer: 'https://www.example.com/blog/a/?x=1#top' })).status).toBe(204);
    expect((await send({ path: '/gone/', referrer: '\u00a0https://example.com/b/' })).status).toBe(204);
    expect((await send({ path: '/gone/', referrer: 'https://news.ycombinator.com/item?id=1' })).status).toBe(204);
    expect((await send({ path: '/gone/' })).status).toBe(204);
    expect((await send({ path: '/gone/' }, { ua: 'Googlebot/2.1' })).status).toBe(204);
    expect((await send({ path: 'gone' })).status).toBe(400);
    expect((await send({ path: '/gone/' }, { origin: 'https://evil.com' })).status).toBe(403);

    expect((await events()).map((row) => [row.type, row.slug, row.path, row.referrer, row.source_group])).toEqual([
      ['missing', 'missing', '/gone/', '/blog/a/', 'internal'],
      ['missing', 'missing', '/gone/', '/b/', 'internal'],
      ['missing', 'missing', '/gone/', 'news.ycombinator.com', expect.any(String)],
      ['missing', 'missing', '/gone/', 'direct', 'direct'],
    ]);
    expect(await pageStat('missing')).toBeNull();
  });

  it('accepts outbound destinations only for the original view owner and discards identifying context', async () => {
    const site = 'example.com';
    const view = await post('/api/v1/views', { site, path: '/post/' });
    const { id } = await view.json<{ id: number }>();
    const route = '/api/v1/outbound';
    const body = { site, id, destination: 'github.com/risan/demo' };
    for (const destination of [null, 'example.com', 'www.example.com', 'docs.example/private', 'a.co?q=1',
      'https://a.co', 'a.co#title', 'github.com/org/repo/issues', 'github.com/u/r?query']) {
      expect((await post(route, { ...body, destination })).status).toBe(400);
    }

    expect((await post(route, body, { origin: 'https://other.example' })).status).toBe(403);
    expect((await post(route, body, { ua: FIREFOX })).status).toBe(204);
    expect((await post(route, { ...body, id: id + 1 })).status).toBe(204);
    expect(await events()).toHaveLength(1);
    expect((await post(route, body)).status).toBe(204);
    const rows = await events();
    expect(rows[1]).toMatchObject({ type: 'outbound', slug: 'post', path: body.destination, visitor_hash: null });
    expect(await pageStat('post')).toEqual({ views: 1, likes: 0 });
  });

  it('accepts clicks on named buttons only for the original view owner', async () => {
    const site = 'example.com';
    const view = await post('/api/v1/views', { site, path: '/post/', utm_campaign: 'december' });
    const { id } = await view.json<{ id: number }>();
    const route = '/api/v1/clicks';
    for (const name of [null, undefined, 5, {}, '', ' \n ']) {
      expect((await post(route, { site, id, name })).status).toBe(400);
    }

    const body = { site, id, name: '  Sign\n   up\u0000 ' };
    expect((await post(route, body, { origin: 'https://other.example' })).status).toBe(403);
    expect((await post(route, body, { ua: FIREFOX })).status).toBe(204);
    expect((await post(route, { ...body, id: id + 1 })).status).toBe(204);
    expect(await events()).toHaveLength(1);
    expect((await post(route, body)).status).toBe(204);
    expect((await post(route, { ...body, name: '🎉'.repeat(80) })).status).toBe(204);
    const rows = await events();
    expect(rows[1]).toMatchObject({
      type: 'click', slug: 'post', path: 'Sign up', visitor_hash: rows[0].visitor_hash, utm_campaign: 'december',
    });
    expect(rows[2].path).toBe('🎉'.repeat(64));
    expect(await pageStat('post')).toEqual({ views: 1, likes: 0 });
    for (const wrong of [true, [id], { toString: null }, null, 'x']) {
      expect((await post(route, { ...body, id: wrong })).status).toBe(400);
    }
  });

  it('has a separate limit for clicks, so they cannot stop the page views', async () => {
    const keys: string[] = [];
    const limits = { EVENT_LIMITER: { limit: async ({ key }: { key: string }) => {
      keys.push(key);
      return { success: !key.startsWith('click:') };
    } } };
    const send = (route: string) => call(new Request(BASE + route, {
      method: 'POST', headers: { Origin: 'https://example.com', 'CF-Connecting-IP': '192.0.2.1' },
      body: JSON.stringify({ site: 'example.com', path: '/', id: 1, name: 'Sign up' }),
    }), undefined, limits);
    expect((await send('/api/v1/clicks')).status).toBe(429);
    expect((await send('/api/v1/views')).status).toBe(200);
    expect(keys).toEqual(['click:192.0.2.1', '192.0.2.1']);
  });

  it.each([
    ['192.0.2.1', '192.0.2.1'],
    ['2001:db8:1:2:aaaa:bbbb:cccc:dddd', '2001:db8:1:2'],
    ['2001:db8:1:2::1', '2001:db8:1:2'],
    ['2001:db8::1', '2001:db8:0:0'],
    ['::1', '0:0:0:0'],
    ['2001::1:aaaa:bbbb:cccc:dddd', '2001:0:0:1'],
    ['::ffff:192.0.2.1', '::ffff:192.0.2.1'],
  ])('counts the requests of %s under %s', async (ip, expected) => {
    const keys: string[] = [];
    const limiter = { limit: async ({ key }: { key: string }) => ({ success: keys.push(key) === 0 }) };
    const routes = {
      '/api/v1/views': expected,
      '/api/v1/popular?site=example.com': `popular:${expected}`,
      '/public/example.com': `public:${expected}`,
    };
    for (const route of Object.keys(routes)) {
      const method = route === '/api/v1/views' ? 'POST' : 'GET';
      const request = new Request(BASE + route, { method, headers: { 'CF-Connecting-IP': ip } });
      expect((await call(request, undefined, { EVENT_LIMITER: limiter })).status).toBe(429);
    }

    expect(keys).toEqual(Object.values(routes));
  });

  it('counts two IPv6 addresses of one connection as two visitors', async () => {
    for (const ip of ['2001:db8:1:2::1', '2001:db8:1:2::2']) {
      await post('/api/v1/views', { site: 'example.com', path: '/a' }, { ip });
    }

    const [first, second] = await events();
    expect(first.visitor_hash).not.toBe(second.visitor_hash);
  });

  it('keeps the max engaged time, capped at 30 minutes, for the same visitor only (AC7)', async () => {
    const view = await post('/api/v1/views', { site: 'example.com', path: '/a' });
    const { id } = await view.json<{ id: number }>();
    const engaged = async () => (await env.DB.prepare('SELECT engaged_ms FROM events WHERE id = ?1').bind(id).first())?.engaged_ms;

    const stranger = await post('/api/v1/engagement', { site: 'example.com', id, engaged_ms: 9000 }, { ua: FIREFOX });
    expect(stranger.status).toBe(204);
    const otherIp = await post('/api/v1/engagement', { site: 'example.com', id, engaged_ms: 9000 }, { ip: '192.0.2.99' });
    expect(otherIp.status).toBe(204);
    expect(await engaged()).toBeNull();

    expect((await post('/api/v1/engagement', { site: 'example.com', id, engaged_ms: 5000 })).status).toBe(204);
    expect(await engaged()).toBe(5000);

    await post('/api/v1/engagement', { site: 'example.com', id, engaged_ms: 3000 });
    expect(await engaged()).toBe(5000);

    await post('/api/v1/engagement', { site: 'example.com', id, engaged_ms: 99_999_999 });
    expect(await engaged()).toBe(1_800_000);
  });

  it('rejects a body without a numeric id', async () => {
    expect((await post('/api/v1/engagement', { site: 'example.com', id: 'x', engaged_ms: 5 })).status).toBe(400);
  });

  it('counts no time for a value that cannot become a number', async () => {
    const { id } = await (await post('/api/v1/views', { site: 'example.com', path: '/a' })).json<{ id: number }>();
    const response = await post('/api/v1/engagement', { site: 'example.com', id, engaged_ms: { toString: 1, valueOf: 1 } });
    expect(response.status).toBe(204);
    expect(await events()).toMatchObject([{ engaged_ms: 0 }]);
  });

  it('stores scroll_depth, keeps the max, clamps to 0..100, and ignores invalid values', async () => {
    const view = await post('/api/v1/views', { site: 'example.com', path: '/a' });
    const { id } = await view.json<{ id: number }>();
    const row = async () =>
      env.DB.prepare('SELECT engaged_ms, scroll_depth FROM events WHERE id = ?1').bind(id).first();

    // Stranger cannot write scroll depth.
    expect((await post('/api/v1/engagement', { site: 'example.com', id, engaged_ms: 1000, scroll_depth: 90 }, { ua: FIREFOX })).status).toBe(204);
    expect(await row()).toEqual({ engaged_ms: null, scroll_depth: null });

    await post('/api/v1/engagement', { site: 'example.com', id, engaged_ms: 1000, scroll_depth: 42.4 });
    expect(await row()).toEqual({ engaged_ms: 1000, scroll_depth: 42 });

    // Lower value, missing value, and non-numeric values must not clobber existing scroll_depth.
    await post('/api/v1/engagement', { site: 'example.com', id, engaged_ms: 2000, scroll_depth: 10 });
    await post('/api/v1/engagement', { site: 'example.com', id, engaged_ms: 2000 });
    await post('/api/v1/engagement', { site: 'example.com', id, engaged_ms: 2000, scroll_depth: 'bad' });
    await post('/api/v1/engagement', { site: 'example.com', id, engaged_ms: 2000, scroll_depth: '' });
    await post('/api/v1/engagement', { site: 'example.com', id, engaged_ms: 2000, scroll_depth: '   ' });
    await post('/api/v1/engagement', { site: 'example.com', id, engaged_ms: 2000, scroll_depth: false });
    await post('/api/v1/engagement', { site: 'example.com', id, engaged_ms: 2000, scroll_depth: true });
    await post('/api/v1/engagement', { site: 'example.com', id, engaged_ms: 2000, scroll_depth: [] });
    await post('/api/v1/engagement', { site: 'example.com', id, engaged_ms: 2000, scroll_depth: [50] });
    await post('/api/v1/engagement', { site: 'example.com', id, engaged_ms: 2000, scroll_depth: null });
    expect(await row()).toEqual({ engaged_ms: 2000, scroll_depth: 42 });

    // Upper clamp.
    await post('/api/v1/engagement', { site: 'example.com', id, engaged_ms: 2000, scroll_depth: 150 });
    expect(await row()).toEqual({ engaged_ms: 2000, scroll_depth: 100 });

    // Lower clamp on a fresh view.
    const view2 = await post('/api/v1/views', { site: 'example.com', path: '/b' });
    const { id: id2 } = await view2.json<{ id: number }>();
    await post('/api/v1/engagement', { site: 'example.com', id: id2, engaged_ms: 1000, scroll_depth: -25 });
    expect(await env.DB.prepare('SELECT scroll_depth FROM events WHERE id = ?1').bind(id2).first()).toEqual({
      scroll_depth: 0,
    });
  });
});

describe('stats routes', () => {
  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
    await env.DB.prepare("INSERT INTO page_stats (site, slug, views, likes) VALUES ('example.com', 'a', 3, 2), ('example.com', 'b', 1, 0)").run();
  });

  it('returns single and batch stats', async () => {
    const single = await call(new Request(`${BASE}/api/v1/stats?site=example.com&slug=a`));
    expect(single.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await single.json()).toEqual({ site: 'example.com', slug: 'a', views: 3, likes: 2 });

    const batch = await call(new Request(`${BASE}/api/v1/stats/batch?site=example.com&slugs=a,b,zzz`));
    expect(await batch.json()).toEqual({ site: 'example.com', stats: { a: { views: 3, likes: 2 }, b: { views: 1, likes: 0 } } });

    await env.DB.prepare("INSERT INTO page_stats (site, slug, views, likes) VALUES ('example.com', '__proto__', 4, 0)").run();
    const odd = await call(new Request(`${BASE}/api/v1/stats/batch?site=example.com&slugs=__proto__`));
    expect(await odd.text()).toContain('"__proto__":{"views":4,"likes":0}');
  });

  it('requires a known site on v1 routes', async () => {
    expect((await call(new Request(`${BASE}/api/v1/stats?slug=a`))).status).toBe(400);
    expect((await call(new Request(`${BASE}/api/v1/stats?site=nope.com&slug=a`))).status).toBe(400);
    expect((await call(new Request(`${BASE}/api/v1/stats/batch?slugs=a`))).status).toBe(400);
  });
});

describe('legacy routes (R9)', () => {
  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('risanb.com', 'Risan', 'risanb.com')").run();
  });

  it('fall back to the default site when site is missing', async () => {
    const origin = 'https://risanb.com';
    const view = await post('/api/views', { slug: 'hello' }, { origin });
    expect(view.status).toBe(200);
    expect(await view.json()).toMatchObject({ ok: true, views: 1, likes: 0 });

    const like = await post('/api/likes', { slug: 'hello', count: 2 }, { origin });
    expect(await like.json()).toEqual({ ok: true, views: 1, likes: 2 });

    const stats = await call(new Request(`${BASE}/api/stats?slug=hello`));
    expect(await stats.json()).toEqual({ site: 'risanb.com', slug: 'hello', views: 1, likes: 2 });

    const rows = await events();
    expect(rows.map((r) => [r.site, r.type, r.path, r.value])).toEqual([
      ['risanb.com', 'view', '/hello/', 1],
      ['risanb.com', 'like', '/hello/', 2],
    ]);
  });

  it('still check the Origin', async () => {
    expect((await post('/api/views', { slug: 'hello' }, { origin: 'https://evil.com' })).status).toBe(403);
  });
});

describe('daily salt', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('creates one salt per day and deletes older days', async () => {
    await env.DB.prepare("INSERT INTO salts (day, salt) VALUES ('2000-01-01', 'old')").run();

    const first = await loadDailySalt(env.DB, '2026-12-20');
    const second = await loadDailySalt(env.DB, '2026-12-20');
    expect(first).toMatch(/^[0-9a-f]{32}$/);
    expect(second).toBe(first);

    const { results } = await env.DB.prepare('SELECT day FROM salts').all();
    expect(results).toEqual([{ day: '2026-12-20' }]);
  });
});
