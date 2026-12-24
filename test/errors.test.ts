import { afterEach, expect, it, vi } from 'vitest';
import { ERROR_REPORTS } from '../generated/dashboard-assets.generated';
import { reportError } from '../src/errors';
import { startErrorReports } from '../web/errors';

const files = import.meta.glob<string>('../web/vendor/ooops/*', { query: '?raw', import: 'default', eager: true });

afterEach(() => vi.unstubAllGlobals());

it('reports nothing unless the build has an address, a key and a release', () => {
  const endpoint = 'https://errors.example.com/api/ingest';
  expect(startErrorReports(endpoint, undefined, '0123456')).toBeNull();
  expect(startErrorReports(undefined, 'abc', '0123456')).toBeNull();
  // Not a build in Cloudflare.
  expect(startErrorReports(endpoint, 'abc', undefined)).toBeNull();
});

it('reports no error of the Worker by default', () => {
  const send = vi.fn();
  vi.stubGlobal('fetch', send);
  expect(ERROR_REPORTS).toBeNull();
  reportError(new Error('failed'), 'backup');
  expect(send).not.toHaveBeenCalled();
});

it('sends errors with the release to the address of the build', async () => {
  const send = vi.fn(async (_url: string, _init: { body: string }) => new Response('{}'));
  vi.stubGlobal('fetch', send);
  const client = startErrorReports('https://errors.example.com/api/ingest', 'abc', '0123456')!;
  client.captureException(new Error('No site "budi.example"', { cause: { site: 'budi.example' } }));
  await client.flush();
  client.close();

  expect(send).toHaveBeenCalledOnce();
  const [url, { body }] = send.mock.calls[0]!;
  expect(url).toBe('https://errors.example.com/api/ingest?key=abc');
  expect(body).toContain('No site <text>');
  expect(body).not.toContain('budi');
  expect(JSON.parse(body)).toMatchObject({ release: '0123456', environment: 'production' });
});

it('has an unchanged export of Ooops!', async () => {
  const read = (name: string) => files[`../web/vendor/ooops/${name}`]!;
  const { files: hashes } = JSON.parse(read('manifest.json')) as { files: Record<string, string> };
  expect(Object.keys(files)).toHaveLength(Object.keys(hashes).length + 1);

  for (const [name, hash] of Object.entries(hashes)) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(read(name)));
    expect([...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join(''), name).toBe(hash);
  }
});
