import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:test';
import { call, resetDb } from './helpers';

const BASE = 'https://stats.example.com';

async function loadScript(): Promise<string> {
  const response = await call(new Request(`${BASE}/script.js`));
  return response.text();
}

interface FakeOptions {
  hostname?: string;
  search?: string;
  site?: string | null;
  auto?: string | null;
  webdriver?: boolean;
  slugMeta?: string | null;
}

class FakeCustomEvent {
  constructor(
    public type: string,
    public init: { detail: unknown }
  ) {}

  get detail(): unknown {
    return this.init.detail;
  }
}

/**
 * Runs the tracker against fake browser globals. Its fetch goes to the real worker, with the
 * Origin header a browser would add.
 */
function runTracker(source: string, options: FakeOptions = {}) {
  const hostname = options.hostname ?? 'example.com';
  const listeners: Record<string, ((event?: unknown) => void)[]> = {};
  const dispatched: FakeCustomEvent[] = [];
  const beacons: { url: string; body: string }[] = [];
  const requests: { url: string; body: unknown }[] = [];

  const location = {
    hostname,
    pathname: '/blog/first/',
    search: options.search ?? '',
    get href() {
      return `https://${hostname}${this.pathname}${this.search}`;
    },
  };

  const document = {
    currentScript: {
      src: `${BASE}/script.js`,
      getAttribute: (name: string) => {
        if (name === 'data-site') {
          return options.site === undefined ? 'example.com' : options.site;
        }

        if (name === 'data-auto') {
          return options.auto ?? null;
        }

        return null;
      },
    },
    referrer: 'https://www.google.com/',
    visibilityState: 'visible',
    querySelector: () => (options.slugMeta ? { getAttribute: () => options.slugMeta } : null),
    addEventListener: (type: string, fn: () => void) => {
      (listeners[`document:${type}`] ??= []).push(fn);
    },
    dispatchEvent: (event: FakeCustomEvent) => {
      dispatched.push(event);
      return true;
    },
  };

  const window: Record<string, unknown> = {
    addEventListener: (type: string, fn: () => void) => {
      (listeners[`window:${type}`] ??= []).push(fn);
    },
  };

  const history = {
    pushState(_state: unknown, _title: string, url: string) {
      location.pathname = url;
    },
  };

  const navigator = {
    webdriver: options.webdriver ?? false,
    sendBeacon: (url: string, body: string) => {
      beacons.push({ url, body });
      return true;
    },
  };

  const fetch = async (url: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    headers.set('Origin', `https://${hostname}`);
    headers.set('CF-Connecting-IP', '198.51.100.40');
    headers.set('User-Agent', 'Mozilla/5.0 (Windows NT 10.0) Chrome/126.0.0.0 Safari/537.36');
    requests.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
    return call(new Request(url, { ...init, headers }));
  };

  const warn = vi.fn();
  const run = new Function('window', 'document', 'navigator', 'location', 'history', 'fetch', 'console', 'CustomEvent', source);
  run(window, document, navigator, location, history, fetch, { warn, error: warn, log: warn }, FakeCustomEvent);

  const api = window.cfAnalytics as {
    pageview: () => Promise<unknown>;
    like: (count?: number, opts?: { slug?: string; keepalive?: boolean }) => Promise<unknown>;
    stats: (slug?: string) => Promise<unknown>;
    last: Promise<unknown>;
  };

  const fire = (key: string) => {
    for (const fn of listeners[key] ?? []) {
      fn();
    }
  };

  return { api, beacons, requests, dispatched, document, history, location, fire, warn };
}

describe('GET /script.js (AC10)', () => {
  it('serves cacheable public JavaScript that parses', async () => {
    const response = await call(new Request(`${BASE}/script.js`));

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/javascript; charset=utf-8');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600');

    const body = await response.text();
    expect(() => new Function(body)).not.toThrow();
    expect(body).not.toContain('http://localhost');
    expect(body.length).toBeLessThan(5000);
  });

  it('does nothing outside a browser', async () => {
    const source = await loadScript();
    expect(() => new Function('document', source)(undefined)).not.toThrow();
  });
});

describe('tracker behavior (R6)', () => {
  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends a page view the worker accepts, then reports it', async () => {
    const source = await loadScript();
    const tracker = runTracker(source, { search: '?utm_source=Newsletter&utm_campaign=launch' });

    const data = await tracker.api.last;
    expect(data).toMatchObject({ ok: true, views: 1, likes: 0 });
    expect(tracker.requests[0]).toEqual({
      url: `${BASE}/api/v1/event`,
      body: {
        site: 'example.com',
        path: '/blog/first/',
        referrer: 'https://www.google.com/',
        utm_source: 'Newsletter',
        utm_campaign: 'launch',
      },
    });
    expect(tracker.dispatched.map((e) => [e.type, e.detail])).toEqual([
      ['cf-analytics:pageview', { slug: 'blog/first', views: 1, likes: 0 }],
    ]);

    const row = await env.DB.prepare('SELECT source_group, utm_source FROM events').first();
    expect(row).toEqual({ source_group: 'search', utm_source: 'newsletter' });
  });

  it('uses the slug meta tag', async () => {
    const tracker = runTracker(await loadScript(), { slugMeta: 'my-post' });
    await tracker.api.last;

    expect(tracker.requests[0].body).toMatchObject({ slug: 'my-post' });
    expect(tracker.dispatched[0].detail).toMatchObject({ slug: 'my-post' });
  });

  it('sends engaged time when the page is hidden', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const tracker = runTracker(await loadScript());
    const { id } = (await tracker.api.last) as { id: number };
    vi.setSystemTime(Date.now() + 5000);

    tracker.document.visibilityState = 'hidden';
    tracker.fire('document:visibilitychange');

    expect(tracker.beacons).toHaveLength(1);
    expect(tracker.beacons[0].url).toBe(`${BASE}/api/v1/engagement`);
    expect(JSON.parse(tracker.beacons[0].body)).toEqual({ site: 'example.com', id, engaged_ms: 5000 });
  });

  it('tracks SPA navigation with the previous URL as referrer', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const tracker = runTracker(await loadScript());
    await tracker.api.last;
    vi.setSystemTime(Date.now() + 2000);

    tracker.history.pushState({}, '', '/blog/first/');
    expect(tracker.requests).toHaveLength(1);

    tracker.history.pushState({}, '', '/about/');
    await tracker.api.last;

    expect(tracker.requests).toHaveLength(2);
    expect(tracker.requests[1].body).toMatchObject({ path: '/about/', referrer: 'https://example.com/blog/first/' });
    expect(tracker.beacons).toHaveLength(1);
    expect(JSON.parse(tracker.beacons[0].body)).toMatchObject({ engaged_ms: 2000 });
  });

  it('exposes like and stats', async () => {
    const tracker = runTracker(await loadScript());
    await tracker.api.last;

    expect(await tracker.api.like(3)).toEqual({ ok: true, views: 1, likes: 3 });
    expect(await tracker.api.stats()).toEqual({ site: 'example.com', slug: 'blog/first', views: 1, likes: 3 });
    expect(await tracker.api.like(1, { slug: 'other' })).toEqual({ ok: true, views: 0, likes: 1 });
  });

  it('skips localhost, .local hosts and automated browsers', async () => {
    const source = await loadScript();

    for (const options of [{ hostname: 'localhost' }, { hostname: 'mac.local' }, { hostname: '127.0.0.1' }, { webdriver: true }]) {
      const tracker = runTracker(source, options);
      expect(await tracker.api.last).toBeNull();
      expect(await tracker.api.like(1)).toBeNull();
      expect(await tracker.api.stats('x')).toBeNull();
      expect(tracker.requests).toHaveLength(0);
    }
  });

  it('warns and stops without data-site, and honors data-auto="false"', async () => {
    const source = await loadScript();

    const missing = runTracker(source, { site: null });
    expect(missing.warn).toHaveBeenCalled();
    expect(missing.requests).toHaveLength(0);

    const manual = runTracker(source, { auto: 'false' });
    expect(manual.requests).toHaveLength(0);
    await manual.api.pageview();
    expect(manual.requests).toHaveLength(1);
  });
});
