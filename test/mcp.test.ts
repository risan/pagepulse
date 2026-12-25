import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { call, devAccess, resetDb } from './helpers';

const URL_ = 'https://stats.example.com/mcp';
const ON = { MCP_ACCESS_AUD: 'test-aud', ACCESS_AUD: 'dashboard-aud' };

function post(headers: Record<string, string> = {}): Request {
  return new Request(URL_, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
}

/** The official client, as an assistant uses it. */
async function connect(settings: Record<string, string> = {}): Promise<Client> {
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(URL_), {
      fetch: (input, init) => call(new Request(input, init), devAccess(), { ...ON, ...settings }),
    }),
  );
  return client;
}

async function use(name: string, args: Record<string, unknown> = {}, settings?: Record<string, string>) {
  const client = await connect(settings);
  const result = await client.callTool({ name, arguments: args });
  const [content] = result.content as { text: string }[];
  return { failed: result.isError === true, text: content.text, data: () => JSON.parse(content.text) };
}

async function view(path: string, source = 'search', referrer: string | null = 'google.com', at = "datetime('now', '-1 hour')") {
  await env.DB.prepare(
    `INSERT INTO events (site, type, slug, path, referrer, source_group, country, device, created_at, visitor_hash)
     VALUES ('example.com', 'view', ?, ?, ?, ?, 'DE', 'mobile', ${at}, ?)`,
  )
    .bind(path.replace(/^\/|\/$/g, ''), path, referrer, source, crypto.randomUUID())
    .run();
}

beforeEach(async () => {
  await resetDb();
  await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', 'Example', 'example.com')").run();
});

describe('Who may use the MCP server', () => {
  it('answers an assistant that signed in through its own Access application', async () => {
    const response = await call(post(), devAccess(), ON);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it.each([
    ['is off without MCP_ACCESS_AUD', { MCP_ACCESS_AUD: undefined }, 404],
    ['is off when the dashboard is open to every application', { ACCESS_AUD: undefined }, 404],
    ['is off when it shares the application of the dashboard', { ACCESS_AUD: 'test-aud' }, 404],
    ['refuses the login of another application', { MCP_ACCESS_AUD: 'another-app' }, 403],
  ])('%s', async (_, settings, status) => {
    expect((await call(post(), devAccess(), { ...ON, ...settings })).status).toBe(status);
  });

  it('refuses a request that Access did not check, also with headers that claim it', async () => {
    const headers = { 'Cf-Access-Jwt-Assertion': 'a.b.c', 'Cf-Access-Authenticated-User-Email': 'owner@example.com' };
    expect((await call(post(headers), undefined, ON)).status).toBe(403);
  });

  it('gives nothing to other websites below its address', async () => {
    const response = await call(new Request(`${URL_}/`, { method: 'OPTIONS' }), undefined, ON);
    expect(response.status).toBe(403);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('refuses a browser on another website', async () => {
    expect((await call(post({ Origin: 'https://evil.example' }), devAccess(), ON)).status).toBe(403);
    expect((await call(post({ Origin: 'null' }), devAccess(), ON)).status).toBe(403);
  });

  it('does not open the dashboard for the login of an assistant', async () => {
    const request = new Request('https://stats.example.com/dashboard/api/sites');
    expect((await call(request, devAccess(), ON)).status).toBe(403);
  });
});

describe('The tools', () => {
  it('has one tool that changes something, and none that removes', async () => {
    const { tools } = await (await connect()).listTools();
    expect(tools.map(({ name, annotations }) => [name, annotations?.readOnlyHint])).toEqual([
      ['list_sites', true],
      ['get_report', true],
      ['compare_sources', true],
      ['search_pages', true],
      ['get_live_visitors', true],
      ['add_site', false],
    ]);
  });

  it('lists the sites with their latest views', async () => {
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('quiet.example', 'Quiet', 'quiet.example')").run();
    await view('/a/');
    expect((await use('list_sites')).data()).toEqual([
      expect.objectContaining({ id: 'example.com', public_stats: false, views_24h: 1, last_view: expect.any(String) }),
      expect.objectContaining({ id: 'quiet.example', views_24h: 0, last_view: null }),
    ]);
  });

  it('creates the tables of a new install', async () => {
    await resetDb('SELECT 1;');
    expect((await use('list_sites')).data()).toEqual([]);
  });

  it('reports the chosen sections, and says which lists are cut', async () => {
    await Promise.all(['/a/', '/a/', '/b/', '/c/'].map((path) => view(path)));
    const report = (await use('get_report', { site: 'example.com', sections: ['pages', 'countries'], limit: 2 })).data();

    expect(report.summary).toMatchObject({ views: 4, visitors: 4 });
    expect(report.pages.map(({ slug, views }: { slug: string; views: number }) => [slug, views])).toEqual([['a', 2], ['b', 1]]);
    expect(report.countries).toEqual([{ code: 'DE', views: 4 }]);
    expect(report.cut).toEqual({ pages: '2 of 3 rows' });
    expect(report).not.toHaveProperty('channels');
  });

  it('filters by page, by value, and by a value to leave out', async () => {
    await view('/a/');
    await view('/a/', 'social', 'reddit.com');
    await view('/b/');
    const views = async (filters: Record<string, unknown>) =>
      (await use('get_report', { site: 'example.com', ...filters })).data().summary.views;

    expect(await views({ page: '/a/' })).toBe(2);
    expect(await views({ only: { referrer: 'Google' } })).toBe(2);
    expect(await views({ page: 'a', without: { referrer: 'social:Reddit' } })).toBe(1);
    expect(await views({ without: { page: 'a' } })).toBe(1);
    expect(await views({ site: 'all', without: { page: 'example.com/a' } })).toBe(1);
  });

  it('uses the days of the time zone, by default the one of the emails', async () => {
    await view('/a/', 'direct', null, "'2026-03-01 20:00:00'");
    const dates = { site: 'example.com', from: '2026-03-02', to: '2026-03-02' };
    const views = async (more: object, settings?: Record<string, string>) =>
      (await use('get_report', { ...dates, ...more }, settings)).data().summary.views;

    expect(await views({ time_zone: 'Asia/Jakarta' })).toBe(1);
    expect(await views({ time_zone: 'UTC' })).toBe(0);
    expect(await views({}, { REPORT_TIME_ZONE: 'Asia/Jakarta' })).toBe(1);
  });

  it('compares the sources, finds pages, and counts live visitors', async () => {
    await view('/hello-world/', 'search', 'google.com', "datetime('now')");
    const site = 'example.com';
    expect((await use('compare_sources', { site })).data()).toEqual([expect.objectContaining({ name: 'Search', views: 1 })]);
    expect((await use('search_pages', { site, query: 'hello' })).data().pages).toEqual([{ slug: 'hello-world', path: '/hello-world/' }]);
    expect((await use('get_live_visitors', { site })).data()).toEqual({ live: 1 });
  });

  it('adds a site, and returns the script tag for it', async () => {
    const added = (await use('add_site', { domain: 'https://www.New.example/about', name: 'New' })).data();
    expect(added.site).toMatchObject({ id: 'new.example', name: 'New', domain: 'new.example' });
    expect(added.script_tag).toBe('<script defer src="https://stats.example.com/script.js" data-site="new.example"></script>');

    expect(await use('add_site', { domain: 'new.example' })).toMatchObject({ failed: true, text: 'new.example is already added' });
  });

  it.each([
    ['get_report', { site: 'nobody.example' }, 'Unknown site'],
    ['get_report', { site: 'example.com', from: '2026-01-01' }, 'Set both from and to'],
    ['get_report', { site: 'example.com', from: '2026-01-02', to: '2026-01-01' }, 'The end date must be on or after the start date.'],
    ['get_report', { site: 'example.com', time_zone: 'Mars/Base' }, 'Unknown time zone: Mars/Base'],
    ['get_report', { site: 'example.com', only: { channel: 'tv' } }, 'channel'],
    ['get_report', { site: 'example.com', only: { countries: 'DE' } }, 'countries'],
    ['compare_sources', { site: 'nobody.example' }, 'Unknown site'],
    ['add_site', { domain: 'not a domain' }, 'Enter a domain like example.com'],
  ])('%s explains what is wrong with %j', async (name, args, message) => {
    const result = await use(name, args);
    expect(result.failed).toBe(true);
    expect(result.text).toContain(message);
  });

  it('does not repeat an error of the database', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await env.DB.prepare('DROP TABLE events').run();
    expect(await use('get_report', { site: 'example.com' })).toMatchObject({ failed: true, text: 'Internal error' });
    vi.restoreAllMocks();
  });
});
