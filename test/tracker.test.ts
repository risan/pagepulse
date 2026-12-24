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
  outbound?: string;
  webdriver?: boolean;
  missing?: boolean;
  // What this browser stored earlier; null makes storage throw.
  stored?: Record<string, string> | null;
  replaceStateFails?: boolean;
  slugMeta?: string | null;
  prerendering?: boolean;
  // Holds back the fetch for a path until the returned promise resolves.
  gate?: (path: string) => Promise<void> | undefined;
  throwOnQuery?: boolean;
  beaconAccepted?: boolean;
  scroll?: { height: number; view: number; top: number };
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
  const listeners: Record<string, { fn: (event?: unknown) => void; capture: boolean }[]> = {};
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
      hasAttribute: (name: string) => name === 'data-missing' && options.missing === true,
      src: `${BASE}/script.js`,
      getAttribute: (name: string) => {
        if (name === 'data-site') {
          return options.site === undefined ? 'example.com' : options.site;
        }

        if (name === 'data-outbound') {
          return options.outbound ?? null;
        }

        if (name === 'data-auto') {
          return options.auto ?? null;
        }

        return null;
      },
    },
    referrer: 'https://www.google.com/',
    visibilityState: options.prerendering ? 'hidden' : 'visible',
    prerendering: options.prerendering ?? false,
    documentElement: options.scroll
      ? { scrollHeight: options.scroll.height, clientHeight: options.scroll.view, scrollTop: options.scroll.top }
      : undefined,
    body: options.scroll ? { scrollHeight: options.scroll.height } : undefined,
    querySelector: () => {
      if (options.throwOnQuery) {
        throw new Error('broken page');
      }

      return options.slugMeta ? { getAttribute: () => options.slugMeta } : null;
    },
    addEventListener: (type: string, fn: () => void, options?: { capture?: boolean }) => {
      (listeners[`document:${type}`] ??= []).push({ fn, capture: options?.capture === true });
    },
    dispatchEvent: (event: FakeCustomEvent) => {
      dispatched.push(event);
      return true;
    },
  };

  const window: Record<string, unknown> = {
    innerHeight: options.scroll ? options.scroll.view : 0,
    scrollY: options.scroll ? options.scroll.top : 0,
    addEventListener: (type: string, fn: () => void) => {
      (listeners[`window:${type}`] ??= []).push({ fn, capture: false });
    },
  };

  const replaced: string[] = [];
  const history = {
    state: { from: 'router' },
    replaceState(state: unknown, _title: string, url: URL) {
      if (options.replaceStateFails) {
        throw new Error('too many calls');
      }

      expect(state).toEqual({ from: 'router' });
      location.search = url.search;
      replaced.push(String(url));
    },
    pushState(_state: unknown, _title: string, url: string) {
      location.pathname = url;
    },
  };

  const navigator = {
    webdriver: options.webdriver ?? false,
    sendBeacon: (url: string, body: string) => {
      if (options.beaconAccepted === false) {
        return false;
      }

      beacons.push({ url, body });
      return true;
    },
  };

  const fetch = async (url: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    headers.set('Origin', `https://${hostname}`);
    headers.set('CF-Connecting-IP', '198.51.100.40');
    headers.set('User-Agent', 'Mozilla/5.0 (Windows NT 10.0) Chrome/126.0.0.0 Safari/537.36');
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    requests.push({ url, body });
    const gate = body?.path ? options.gate?.(body.path) : undefined;
    if (gate) {
      await gate;
    }

    return call(new Request(url, { ...init, headers }));
  };

  const stored = options.stored === undefined ? {} : options.stored;
  const localStorage = {
    getItem: (key: string) => stored![key] ?? null,
    setItem: (key: string, value: string) => {
      stored![key] = value;
    },
  };

  const warn = vi.fn();
  const globals = {
    window,
    document,
    navigator,
    location,
    history,
    localStorage,
    fetch,
    console: { warn, error: warn, log: warn },
    CustomEvent: FakeCustomEvent,
  };
  new Function(...Object.keys(globals), source)(...Object.values(globals));

  const api = window.cfAnalytics as {
    pageview: () => Promise<unknown>;
    like: (count?: number, opts?: { slug?: string; keepalive?: boolean }) => Promise<unknown>;
    click: (name: string) => Promise<unknown>;
    stats: (slug?: string) => Promise<unknown>;
    last: Promise<unknown>;
  };

  /** When the page stops the event, only the listeners of the capture phase get it. */
  const fire = (key: string, event?: unknown) => {
    for (const { fn, capture } of listeners[key] ?? []) {
      if (capture || !(event as { stopped?: boolean } | undefined)?.stopped) {
        fn(event);
      }
    }
  };

  return { api, beacons, requests, dispatched, window, document, history, location, fire, warn, stored, replaced };
}

function nextTick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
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
    expect(body).not.toMatch(/sessionStorage|document\.cookie|indexedDB|setInterval/);
    expect(body.length).toBeLessThan(5500);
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
      url: `${BASE}/api/v1/views`,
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
    await nextTick();
    expect(tracker.requests).toHaveLength(1);

    tracker.history.pushState({}, '', '/about/');
    await nextTick();
    await tracker.api.last;

    expect(tracker.requests).toHaveLength(2);
    expect(tracker.requests[1].body).toMatchObject({ path: '/about/', referrer: 'https://example.com/blog/first/' });
    expect(tracker.beacons).toHaveLength(1);
    expect(JSON.parse(tracker.beacons[0].body)).toMatchObject({ engaged_ms: 2000 });
  });

  it('sends engaged time only when it grew (hidden then pagehide sends once)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const tracker = runTracker(await loadScript());
    await tracker.api.last;
    vi.setSystemTime(Date.now() + 3000);

    tracker.document.visibilityState = 'hidden';
    tracker.fire('document:visibilitychange');
    tracker.fire('window:pagehide');
    expect(tracker.beacons).toHaveLength(1);

    tracker.document.visibilityState = 'visible';
    tracker.fire('document:visibilitychange');
    vi.setSystemTime(Date.now() + 2000);
    tracker.document.visibilityState = 'hidden';
    tracker.fire('document:visibilitychange');

    expect(tracker.beacons.map((b) => JSON.parse(b.body).engaged_ms)).toEqual([3000, 5000]);
  });

  it('keeps the id of the latest page view when an older response arrives last', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let releaseFirst: () => void = () => {};
    const firstHeld = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const tracker = runTracker(await loadScript(), {
      gate: (path) => (path === '/blog/first/' ? firstHeld : undefined),
    });

    const first = tracker.api.last;
    await nextTick();
    tracker.history.pushState({}, '', '/about/');
    await nextTick();
    const second = (await tracker.api.last) as { id: number };
    expect(tracker.requests.map(({ body }) => (body as { path: string }).path)).toEqual(['/blog/first/', '/about/']);
    releaseFirst();
    expect(await first).not.toMatchObject({ id: second.id });
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 20));

    vi.setSystemTime(Date.now() + 1000);
    tracker.document.visibilityState = 'hidden';
    tracker.fire('document:visibilitychange');

    expect(tracker.beacons).toHaveLength(1);
    expect(JSON.parse(tracker.beacons[0].body).id).toBe(second.id);
  });

  it('waits for a prerendered page to be shown, with last pending until then', async () => {
    const tracker = runTracker(await loadScript(), { prerendering: true });
    const last = tracker.api.last;
    let settled = false;
    last.then(() => {
      settled = true;
    });
    await nextTick();
    expect(tracker.requests).toHaveLength(0);
    expect(settled).toBe(false);

    tracker.document.prerendering = false;
    tracker.document.visibilityState = 'visible';
    tracker.fire('document:prerenderingchange');

    expect(await last).toMatchObject({ ok: true, views: 1 });
    expect(tracker.requests).toHaveLength(1);
  });

  it('retries the engagement beacon when the browser refused it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const options: FakeOptions = { beaconAccepted: false };
    const tracker = runTracker(await loadScript(), options);
    await tracker.api.last;
    vi.setSystemTime(Date.now() + 3000);

    tracker.document.visibilityState = 'hidden';
    tracker.fire('document:visibilitychange');
    expect(tracker.beacons).toHaveLength(0);

    options.beaconAccepted = true;
    tracker.fire('window:pagehide');
    expect(tracker.beacons.map((b) => JSON.parse(b.body).engaged_ms)).toEqual([3000]);
  });

  it('reads the slug after the router swapped the head, and never throws into the router', async () => {
    const options: FakeOptions = { slugMeta: 'first' };
    const tracker = runTracker(await loadScript(), options);
    await tracker.api.last;

    tracker.history.pushState({}, '', '/about/');
    options.slugMeta = 'about-page';
    await nextTick();
    await tracker.api.last;
    expect(tracker.requests[1].body).toMatchObject({ path: '/about/', slug: 'about-page' });

    options.throwOnQuery = true;
    expect(() => tracker.history.pushState({}, '', '/broken/')).not.toThrow();
    await nextTick();
    expect(tracker.requests).toHaveLength(2);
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

  it('measures scroll depth, keeps the maximum, and resets on SPA navigation', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    const scroll = { height: 2000, view: 500, top: 0 };
    const tracker = runTracker(await loadScript(), { scroll });
    await vi.runAllTimersAsync();
    await tracker.api.last;

    // Initial visible viewport covers 500 / 2000 = 25%.
    vi.setSystemTime(Date.now() + 1000);
    tracker.window.scrollY = 500;
    tracker.fire('window:scroll');
    await vi.advanceTimersByTimeAsync(250);
    // Scrolling back up must not lower max scroll depth.
    tracker.window.scrollY = 100;
    tracker.fire('window:scroll');
    await vi.advanceTimersByTimeAsync(250);

    tracker.document.visibilityState = 'hidden';
    tracker.fire('document:visibilitychange');
    expect(tracker.beacons).toHaveLength(1);
    expect(JSON.parse(tracker.beacons[0].body)).toMatchObject({ engaged_ms: 1500, scroll_depth: 50 });

    // Sends again if scroll depth grew even when engaged time did not.
    tracker.window.scrollY = 1500;
    tracker.fire('window:pagehide');
    expect(tracker.beacons).toHaveLength(2);
    expect(JSON.parse(tracker.beacons[1].body)).toMatchObject({ engaged_ms: 1500, scroll_depth: 100 });

    // Short page on SPA navigation resets max scroll depth to 100% of the new page.
    tracker.document.visibilityState = 'visible';
    tracker.window.scrollY = 0;
    if (tracker.document.documentElement) {
      tracker.document.documentElement.scrollHeight = 400;
    }

    if (tracker.document.body) {
      tracker.document.body.scrollHeight = 400;
    }

    tracker.history.pushState({}, '', '/short/');
    await vi.advanceTimersByTimeAsync(10);
    await tracker.api.last;
    tracker.fire('window:pagehide');
    expect(tracker.beacons).toHaveLength(3);
    expect(JSON.parse(tracker.beacons[2].body)).toMatchObject({ scroll_depth: 100 });
  });

  it('does not attribute the new SPA page scroll depth to the previous page', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    const tracker = runTracker(await loadScript(), { scroll: { height: 2000, view: 500, top: 0 } });
    await vi.runAllTimersAsync();
    const first = (await tracker.api.last) as { id: number };

    // Scroll to 25% (500 / 2000) on the tall article.
    tracker.fire('window:scroll');
    await vi.advanceTimersByTimeAsync(250);

    // Router swaps DOM to a short 400px page right after pushState, before onNavigate runs.
    if (tracker.document.documentElement) {
      tracker.document.documentElement.scrollHeight = 400;
    }

    if (tracker.document.body) {
      tracker.document.body.scrollHeight = 400;
    }

    tracker.history.pushState({}, '', '/short/');
    await vi.advanceTimersByTimeAsync(10);
    await tracker.api.last;

    expect(tracker.beacons).toHaveLength(1);
    expect(JSON.parse(tracker.beacons[0].body)).toMatchObject({ id: first.id, scroll_depth: 25 });
  });

  it('reports a pending view once after a fast hide, even if a new route is active', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tracker = runTracker(await loadScript(), {
      gate: (path) => path === '/blog/first/' ? gate : undefined,
      scroll: { height: 2000, view: 500, top: 500 },
    });
    const pending = tracker.api.last;
    // The first view starts when the script itself has ended.
    await nextTick();
    vi.setSystemTime(Date.now() + 1200);
    tracker.document.visibilityState = 'hidden';
    tracker.fire('document:visibilitychange');
    tracker.fire('window:pagehide');
    tracker.location.pathname = '/next/';
    const next = await tracker.api.pageview() as { id: number };
    expect(tracker.beacons).toHaveLength(0);
    release();
    const first = await pending as { id: number };
    expect(first.id).not.toBe(next.id);
    expect(tracker.beacons.map(({ body }) => JSON.parse(body))).toEqual([
      { site: 'example.com', id: first.id, engaged_ms: 1200, scroll_depth: 50 },
    ]);
  });

  it('does no background posting and only reports external HTTP link activations', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const tracker = runTracker(await loadScript());
    const { id } = await tracker.api.last as { id: number };
    const click = (url: string, button = 0, defaultPrevented = false) => {
      const type = button ? 'auxclick' : 'click';
      tracker.fire('document:' + type, { type, button, defaultPrevented, target: { closest: () => new URL(url) } });
    };
    vi.setSystemTime(Date.now() + 60_000);
    click('https://example.com/read');
    click('http://www.example.com/read');
    click('mailto:someone@example.com');
    click('https://other.example/', 2);
    click('https://other.example/', 0, true);
    await nextTick();
    expect(tracker.requests).toHaveLength(1);
    expect(tracker.beacons).toHaveLength(0);

    click('https://github.com/password_reset/test');
    click('https://www.docs.example/private/abc?q=test#title');
    click('https://github.com/risan/demo/issues/5?utm_source=test', 1);
    await nextTick();
    expect(tracker.beacons.map(({ url, body }) => [url, JSON.parse(body)])).toEqual([
      [BASE + '/api/v1/outbound', { site: 'example.com', id, destination: 'github.com' }],
      [BASE + '/api/v1/outbound', { site: 'example.com', id, destination: 'docs.example' }],
      [BASE + '/api/v1/outbound', { site: 'example.com', id, destination: 'github.com/risan/demo' }],
    ]);
    tracker.document.visibilityState = 'hidden';
    tracker.fire('document:visibilitychange');
    tracker.fire('window:pagehide');
    expect(tracker.beacons).toHaveLength(4);
    expect(tracker.requests).toHaveLength(1);
  });

  const clickOn = (match: object | null, type = 'click', button = 0, link = false) => ({
    type, button, stopped: true, defaultPrevented: true,
    target: { closest: (selector: string) => (selector === '[data-pagepulse-click]' ? match : link || null) },
  });
  const signUp = { getAttribute: () => 'Sign up' };

  it('counts clicks on named buttons, also when the page stops the event or outbound links are off', async () => {
    const tracker = runTracker(await loadScript(), { outbound: 'false' });
    const { id } = await tracker.api.last as { id: number };
    tracker.fire('document:click', clickOn(null));
    tracker.fire('document:click', clickOn(signUp));
    tracker.api.click('Form sent');
    await nextTick();
    expect(tracker.beacons.map(({ url, body }) => [url, JSON.parse(body)])).toEqual([
      [BASE + '/api/v1/clicks', { site: 'example.com', id, name: 'Sign up' }],
      [BASE + '/api/v1/clicks', { site: 'example.com', id, name: 'Form sent' }],
    ]);
  });

  it('counts the middle mouse button only on named links', async () => {
    const tracker = runTracker(await loadScript());
    await tracker.api.last;
    tracker.fire('document:auxclick', clickOn(signUp, 'auxclick', 1));
    tracker.fire('document:auxclick', clickOn(signUp, 'auxclick', 2, true));
    await nextTick();
    expect(tracker.beacons).toHaveLength(0);
    tracker.fire('document:auxclick', clickOn(signUp, 'auxclick', 1, true));
    await nextTick();
    expect(tracker.beacons).toHaveLength(1);
  });

  it('sends no clicks for ignored visits, on localhost, or on the 404 page', async () => {
    for (const options of [{ stored: { pagepulse: 'ignore' } }, { hostname: 'localhost' }, { missing: true }]) {
      for (const beaconAccepted of [true, false]) {
        const tracker = runTracker(await loadScript(), { ...options, beaconAccepted });
        await tracker.api.last;
        tracker.fire('document:click', clickOn(signUp));
        await tracker.api.click('Sign up');
        await nextTick();
        expect(tracker.beacons).toHaveLength(0);
        expect(tracker.requests.filter(({ url }) => url.includes('/clicks'))).toHaveLength(0);
      }
    }
  });

  it('honors the outbound opt-out without disabling views', async () => {
    const tracker = runTracker(await loadScript(), { outbound: 'false' });
    await tracker.api.last;
    tracker.fire('document:click', {
      type: 'click', button: 0, target: { closest: () => new URL('https://docs.example/') },
    });
    await nextTick();
    expect(tracker.requests).toHaveLength(1);
    expect(tracker.beacons).toHaveLength(0);
  });

  it('does not send scroll_depth for a tab that was never visible', async () => {
    const tracker = runTracker(await loadScript(), { auto: 'false', scroll: { height: 400, view: 500, top: 0 } });
    tracker.document.visibilityState = 'hidden';
    await tracker.api.pageview();
    tracker.fire('window:pagehide');

    expect(tracker.beacons).toHaveLength(0);
  });

  it('omits scroll_depth when viewport geometry is unavailable', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const tracker = runTracker(await loadScript());
    await tracker.api.last;
    vi.setSystemTime(Date.now() + 2000);

    tracker.document.visibilityState = 'hidden';
    tracker.fire('document:visibilitychange');
    const body = JSON.parse(tracker.beacons[0].body);
    expect(body).toHaveProperty('engaged_ms', 2000);
    expect(body).not.toHaveProperty('scroll_depth');
  });
});

describe('ignoring own visits', () => {
  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
    await env.DB.prepare(
      "INSERT INTO page_stats (site, slug, views, likes) VALUES ('example.com', 'blog/first', 12, 3)"
    ).run();
  });

  const countEvents = async () =>
    (await env.DB.prepare('SELECT COUNT(*) AS n FROM events').first<{ n: number }>())!.n;

  it('turns counting off from the address, keeps the other parameters and still shows the counters', async () => {
    const tracker = runTracker(await loadScript(), { search: '?a=1&pagepulse=ignore' });
    await tracker.api.last;

    expect(tracker.stored).toEqual({ pagepulse: 'ignore' });
    expect(tracker.replaced).toEqual(['https://example.com/blog/first/?a=1']);
    expect(tracker.dispatched[0].detail).toEqual({ slug: 'blog/first', views: 12, likes: 3 });
    expect(await tracker.api.last).toEqual({ ok: true, id: null, views: 12, likes: 3 });
    expect(await tracker.api.like(5)).toEqual({ ok: true, id: null, views: 12, likes: 3 });

    tracker.document.visibilityState = 'hidden';
    tracker.fire('document:visibilitychange');
    const link = { protocol: 'https:', hostname: 'github.com', pathname: '/' };
    tracker.fire('document:click', { type: 'click', button: 0, target: { closest: () => link } });
    await nextTick();

    expect(tracker.beacons).toEqual([]);
    expect(tracker.requests.every(({ url }) => url.startsWith(`${BASE}/api/v1/stats?`))).toBe(true);
    expect(await countEvents()).toBe(0);
  });

  it('stays off on later pages until counting is turned on again', async () => {
    const source = await loadScript();
    await runTracker(source, { stored: { pagepulse: 'ignore' } }).api.last;
    expect(await countEvents()).toBe(0);

    const tracker = runTracker(source, { stored: { pagepulse: 'ignore' }, search: '?pagepulse=count' });
    expect(await tracker.api.last).toMatchObject({ views: 13 });
    expect(tracker.stored).toEqual({ pagepulse: 'count' });
    expect(tracker.replaced).toEqual(['https://example.com/blog/first/']);
    expect(await runTracker(source, { stored: tracker.stored }).api.last).toMatchObject({ id: expect.any(Number) });
  });

  it('stores nothing for other readers and counts when storage is blocked', async () => {
    const source = await loadScript();
    const reader = runTracker(source);
    expect(await reader.api.last).toMatchObject({ views: 13 });
    expect(reader.stored).toEqual({});
    expect(reader.replaced).toEqual([]);

    await runTracker(source, { stored: null }).api.last;
    expect(await countEvents()).toBe(2);
  });

  it('follows a choice made in another tab, also for a page that was opened earlier', async () => {
    const source = await loadScript();
    const stored: Record<string, string> = {};
    for (const search of ['', '?pagepulse=count']) {
      delete stored.pagepulse;
      const tab = runTracker(source, { stored, search });
      expect(await tab.api.last).toMatchObject({ id: expect.any(Number) });
      runTracker(source, { stored, search: '?pagepulse=ignore' });
      await nextTick();
      expect(stored).toEqual({ pagepulse: 'ignore' });

      const link = { protocol: 'https:', hostname: 'github.com', pathname: '/' };
      tab.fire('document:click', { type: 'click', button: 0, target: { closest: () => link } });
      await new Promise((resolve) => setTimeout(resolve, 5));
      tab.document.visibilityState = 'hidden';
      tab.fire('document:visibilitychange');
      await nextTick();
      expect(tab.beacons, search).toEqual([]);
      expect(await tab.api.like(1), search).toMatchObject({ id: null });
    }

    expect(await countEvents()).toBe(2);
  });

  it('leaves any other value of the parameter alone', async () => {
    const source = await loadScript();
    for (const search of ['?pagepulse=other', '?pagepulse=IGNORE', '?pagepulse=', '?xpagepulse=ignore']) {
      const reader = runTracker(source, { search });
      expect(await reader.api.last, search).toMatchObject({ id: expect.any(Number) });
      expect([reader.stored, reader.replaced], search).toEqual([{}, []]);

      const owner = runTracker(source, { search, stored: { pagepulse: 'ignore' } });
      expect(await owner.api.last, search).toMatchObject({ id: null });
      expect(owner.stored, search).toEqual({ pagepulse: 'ignore' });
    }
  });

  it('does not count this page when the choice cannot be stored or the address cannot change', async () => {
    const source = await loadScript();
    const search = '?pagepulse=ignore';
    const blocked = runTracker(source, { search, stored: null });
    expect(await blocked.api.last).toMatchObject({ id: null });
    expect(blocked.replaced).toHaveLength(1);

    const fixed = runTracker(source, { search, replaceStateFails: true });
    expect(await fixed.api.last).toMatchObject({ id: null });
    expect(fixed.stored).toEqual({ pagepulse: 'ignore' });
    expect(await countEvents()).toBe(0);
  });

  it('uses the choice from the moment a prerendered page is opened, and stores none before', async () => {
    const source = await loadScript();
    const stored: Record<string, string> = { pagepulse: 'ignore' };
    const counting = runTracker(source, { search: '?pagepulse=count', prerendering: true, stored });
    await nextTick();
    expect(stored).toEqual({ pagepulse: 'ignore' });
    expect(counting.requests).toEqual([]);
    counting.fire('document:prerenderingchange');
    expect(await counting.api.last).toMatchObject({ id: expect.any(Number) });
    expect(stored).toEqual({ pagepulse: 'count' });

    for (const missing of [false, true]) {
      stored.pagepulse = 'count';
      const page = runTracker(source, { prerendering: true, stored, missing });
      stored.pagepulse = 'ignore';
      page.fire('document:prerenderingchange');
      await nextTick();
      await page.api.last;
    }

    expect(await countEvents()).toBe(1);
  });
});

describe('missing pages', () => {
  beforeEach(async () => {
    await resetDb();
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
  });

  it('reports the missing page once and nothing else', async () => {
    const tracker = runTracker(await loadScript(), { missing: true });
    expect([await tracker.api.pageview(), await tracker.api.like(2), await tracker.api.last]).toEqual([null, null, null]);
    tracker.history.pushState({}, '', '/other/');
    tracker.document.visibilityState = 'hidden';
    tracker.fire('document:visibilitychange');
    await vi.waitFor(async () => {
      const { results } = await env.DB.prepare('SELECT type, slug, path, referrer, visitor_hash FROM events').all();
      expect(results).toEqual([
        { type: 'missing', slug: 'missing', path: '/blog/first/', referrer: 'google.com', visitor_hash: null },
      ]);
    });

    expect(tracker.requests).toEqual([
      { url: `${BASE}/api/v1/missing`, body: { site: 'example.com', path: '/blog/first/', referrer: 'https://www.google.com/' } },
    ]);
    expect(tracker.beacons).toEqual([]);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM page_stats').first()).toEqual({ n: 0 });
  });

  it('waits until a prerendered page is opened, and skips a browser that is ignored', async () => {
    const source = await loadScript();
    const tracker = runTracker(source, { missing: true, prerendering: true, auto: 'false' });
    expect(tracker.requests).toEqual([]);
    tracker.fire('document:prerenderingchange');
    await nextTick();
    expect(tracker.requests).toHaveLength(1);

    const ignored = runTracker(source, { missing: true, stored: { pagepulse: 'ignore' } });
    await nextTick();
    expect(ignored.requests).toEqual([]);
  });
});
