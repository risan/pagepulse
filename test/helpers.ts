import { env } from 'cloudflare:test';
import schemaSql from '../schema.sql?raw';
import worker from '../src/index';
import type { Env } from '../src/types';

export function splitSql(sql: string): string[] {
  const withoutComments = sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');

  return withoutComments
    .split(';')
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
}

export async function runSql(sql: string): Promise<void> {
  const statements = splitSql(sql).map((statement) => env.DB.prepare(statement));
  await env.DB.batch(statements);
}

// All test files share one cache, so an answer that one test saved must not reach the next one.
const cached = new Set<RequestInfo | URL>();
const put = caches.default.put.bind(caches.default);
caches.default.put = (key, response) => {
  cached.add(key);
  return put(key, response);
};

/** An empty database and an empty cache. */
export async function resetDb(sql: string = schemaSql): Promise<void> {
  const { results } = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'"
  ).all<{ name: string }>();

  await Promise.all([...cached].map((key) => caches.default.delete(key)));
  cached.clear();

  for (const { name } of results) {
    await env.DB.prepare(`DROP TABLE IF EXISTS "${name}"`).run();
  }

  await runSql(sql);
}

function makeCtx(background: Promise<unknown>[], access?: CloudflareAccessContext): ExecutionContext {
  return {
    waitUntil(promise: Promise<unknown>) {
      background.push(promise);
    },
    passThroughOnException() {},
    access,
  } as unknown as ExecutionContext;
}

export function devAccess(email: string = 'owner@example.com'): CloudflareAccessContext {
  return {
    aud: 'test-aud',
    getIdentity: async () => ({ email }),
  };
}

export async function call(
  request: Request,
  access?: CloudflareAccessContext,
  envOverrides: Partial<Env> = {}
): Promise<Response> {
  const background: Promise<unknown>[] = [];
  const response = await worker.fetch(request, { ...env, ...envOverrides }, makeCtx(background, access));
  await Promise.all(background);
  return response;
}
