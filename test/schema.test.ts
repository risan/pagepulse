import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import schemaV1 from './fixtures/schema-v1.sql?raw';
import migrationV2 from '../migrations/0002_v2.sql?raw';
import { resetDb, runSql } from './helpers';

interface Shape {
  tables: Record<string, string[]>;
  indexes: Record<string, string[]>;
}

async function describeSchema(): Promise<Shape> {
  const { results: tables } = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name"
  ).all<{ name: string }>();

  const shape: Shape = { tables: {}, indexes: {} };
  for (const { name } of tables) {
    const { results: columns } = await env.DB.prepare(`PRAGMA table_info("${name}")`).all<{
      name: string;
      type: string;
      notnull: number;
      dflt_value: string | null;
      pk: number;
    }>();
    shape.tables[name] = columns.map((c) => `${c.name} ${c.type} notnull=${c.notnull} default=${c.dflt_value} pk=${c.pk}`);
  }

  const { results: indexes } = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%' ORDER BY name"
  ).all<{ name: string }>();
  for (const { name } of indexes) {
    const { results: columns } = await env.DB.prepare(`PRAGMA index_xinfo("${name}")`).all<{
      name: string | null;
      desc: number;
      key: number;
    }>();
    shape.indexes[name] = columns.filter((c) => c.key === 1).map((c) => `${c.name}${c.desc ? ' DESC' : ''}`);
  }

  return shape;
}

describe('schema', () => {
  it('upgrading v1 with 0002_v2.sql gives the same schema as a fresh schema.sql', async () => {
    await resetDb(schemaV1);
    await env.DB.prepare(
      "INSERT INTO events (site, type, slug, path, referrer, source_group) VALUES ('risanb.com', 'like', 'a', '/a/', 'direct', 'direct')"
    ).run();
    await runSql(migrationV2);
    const upgraded = await describeSchema();
    const oldLike = await env.DB.prepare('SELECT value, visitor_hash FROM events').first();

    await resetDb();
    const fresh = await describeSchema();

    expect(upgraded).toEqual(fresh);
    expect(oldLike).toEqual({ value: 1, visitor_hash: null });
  });

  it('keeps only the indexes the queries use', async () => {
    await resetDb();
    const { indexes, tables } = await describeSchema();

    expect(indexes).toEqual({
      idx_events_site_time: ['site', 'created_at DESC'],
      idx_events_visitor: ['visitor_hash', 'slug'],
    });
    expect(Object.keys(tables)).toEqual(['events', 'page_stats', 'salts', 'sites']);
  });

  it('ships no personal seed rows in schema.sql', async () => {
    await resetDb();
    const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM sites').first<{ n: number }>();
    expect(row?.n).toBe(0);
  });
});
