import { afterEach, expect, it, vi } from 'vitest';
import { startErrorReports } from '../web/errors';

const files = import.meta.glob<string>('../web/vendor/ooops/*', { query: '?raw', import: 'default', eager: true });

afterEach(() => vi.unstubAllGlobals());

it('reports nothing unless the build has an address and a key', () => {
  expect(startErrorReports()).toBeNull();
  expect(startErrorReports('https://errors.example.com/api/ingest', undefined)).toBeNull();
  expect(startErrorReports(undefined, 'abc')).toBeNull();
});

it('sends errors with the release to the address of the build', async () => {
  const send = vi.fn(async (_url: string, _init: { body: string }) => new Response('{}'));
  vi.stubGlobal('fetch', send);
  const client = startErrorReports('https://errors.example.com/api/ingest', 'abc', '0123456')!;
  client.captureException(new Error('boom'));
  await client.flush();
  client.close();

  expect(send).toHaveBeenCalledOnce();
  const [url, { body }] = send.mock.calls[0]!;
  expect(url).toBe('https://errors.example.com/api/ingest?key=abc');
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
