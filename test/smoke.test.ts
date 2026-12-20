import { beforeEach, describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { call, resetDb } from './helpers';

describe('test harness', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('gives each test a D1 database built from schema.sql', async () => {
    const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM events').first<{ n: number }>();
    expect(row?.n).toBe(0);
  });

  it('answers the health check', async () => {
    const response = await call(new Request('https://stats.example.com/api/v1/health'));
    expect(response.status).toBe(200);
  });
});
