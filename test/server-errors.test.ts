import { env } from 'cloudflare:test';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import worker from '../src/index';
import type { Env } from '../src/types';
import { call, devAccess, resetDb } from './helpers';

vi.mock('../generated/dashboard-assets.generated', async (original) => ({
  ...(await original<object>()),
  ERROR_ORIGIN: 'https://errors.example.com',
  ERROR_REPORTS: { endpoint: 'https://errors.example.com/api/ingest', key: 'abc', release: '0123456' },
}));

const send = vi.fn(async (_url: string, _init: { body: string }) => new Response('{}'));
const broken = {
  prepare() {
    throw new Error('No row for "budi@example.com"', { cause: new Error('Visitor "Budi"') });
  },
} as unknown as D1Database;

function report(): { release: string; environment: string; items: Record<string, any>[] } {
  return JSON.parse(send.mock.calls[0]![1].body);
}

beforeEach(async () => {
  send.mockReset().mockImplementation(async () => new Response('{}'));
  vi.stubGlobal('fetch', send);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await resetDb();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const requests = {
  'public request': () => call(new Request('https://stats.example.com/api/v1/popular?site=a'), undefined, { DB: broken }),
  'dashboard request': () =>
    call(new Request('https://stats.example.com/dashboard/api/sites'), devAccess(), { DB: broken }),
};

it.each(Object.entries(requests))('reports a failed %s without private text', async (part, run) => {
  expect((await run()).status).toBe(500);
  await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());

  const [url, { body }] = send.mock.calls[0]!;
  expect(url).toBe('https://errors.example.com/api/ingest?key=abc');
  expect(body).not.toMatch(/budi/i);
  expect(report()).toMatchObject({ release: '0123456', environment: 'production' });
  expect(report().items).toHaveLength(1);
  expect(report().items[0]).toMatchObject({ type: 'Error', message: 'No row for <text>', count: 1, sample: { tags: { part } } });
});

it('reports a failed backup and failed emails without the address of the owner', async () => {
  const reject = async () => {
    throw Object.assign(new Error('Cannot send to owner@example.com'), { code: 'E_REFUSED' });
  };
  const mail = { EMAIL: { send: reject }, REPORT_EMAIL: 'owner@example.com', REPORT_FROM: 'stats@example.com' };
  await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('a', 'A', 'a.example')").run();
  await env.DB.prepare('DROP TABLE salts').run();
  await worker.scheduled({ cron: '*/5 * * * *' } as ScheduledController, { ...env, DB: broken } as Env);
  await worker.scheduled({ cron: '0 * * * *' } as ScheduledController, { ...env, ...mail } as unknown as Env);
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));

  const items = send.mock.calls.map(([, { body }]) => JSON.parse(body).items[0]);
  expect(items.map(({ message, sample }) => [sample.tags.part, message])).toEqual([
    ['backup', 'No row for <text>'],
    ['weekly email', 'the mail service answered E_REFUSED'],
  ]);
  expect(JSON.stringify(send.mock.calls)).not.toMatch(/owner|budi/i);
});

it('does not wait for the tracker, and goes on with the other emails', async () => {
  send.mockImplementation(() => new Promise(() => {}));
  expect((await requests['public request']()).status).toBe(500);
  const mail = { EMAIL: { send: async () => {} }, REPORT_EMAIL: 'owner@example.com', REPORT_FROM: 'stats@example.com' };
  await worker.scheduled({ cron: '0 * * * *' } as ScheduledController, { ...env, ...mail, DB: broken } as unknown as Env);
  const parts = send.mock.calls.map(([, { body }]) => JSON.parse(body).items[0].sample.tags.part);
  expect(parts).toEqual(['public request', 'weekly email', 'spike emails']);
});

it.each(['the tracker does not answer', 'a report cannot be made'])('answers as usual when %s', async (problem) => {
  if (problem === 'a report cannot be made') {
    vi.spyOn(globalThis, 'setInterval').mockImplementation(() => {
      throw new Error('no timers');
    });
  }

  send.mockRejectedValue(new Error('down'));
  const response = await requests['public request']();
  expect([response.status, await response.json()]).toEqual([500, { error: 'Internal error' }]);
});

it('names the tracker only to somebody with access', async () => {
  const policy = async (access?: CloudflareAccessContext) => {
    const response = await call(new Request('https://stats.example.com/dashboard'), access);
    return [response.status, /connect-src [^;]*/.exec(response.headers.get('Content-Security-Policy')!)![0]];
  };
  expect(await policy(devAccess())).toEqual([200, "connect-src 'self' https://errors.example.com"]);
  expect(await policy()).toEqual([403, "connect-src 'self'"]);
});

it('reports nothing for a request that works', async () => {
  expect((await call(new Request('https://stats.example.com/dashboard/api/sites'), devAccess())).status).toBe(200);
  expect((await call(new Request('https://stats.example.com/nothing'))).status).toBe(404);
  expect(send).not.toHaveBeenCalled();
});
