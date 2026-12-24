import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import schemaV1 from './fixtures/schema-v1.sql?raw';
import migrationV2 from '../migrations/0002_v2.sql?raw';
import migrationV3 from '../migrations/0003_scroll_and_slug_index.sql?raw';
import migrationSites from '../migrations/0004_sites.sql?raw';
import migrationNotifications from '../migrations/0005_notifications.sql?raw';
import migrationPublicStats from '../migrations/0006_public_stats.sql?raw';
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
  it('upgrading v1 with every migration gives the same schema as a fresh schema.sql', async () => {
    await resetDb(schemaV1);
    await env.DB.prepare(
      "INSERT INTO events (site, type, slug, path, referrer, source_group) VALUES ('risanb.com', 'like', 'a', '/a/', 'direct', 'direct')"
    ).run();
    await runSql(migrationV2);
    await runSql(migrationV3);
    await runSql(migrationSites);
    await runSql(migrationNotifications);
    await runSql(migrationPublicStats);
    const upgraded = await describeSchema();
    const oldLike = await env.DB.prepare('SELECT value, visitor_hash, scroll_depth FROM events').first();

    await resetDb();
    const fresh = await describeSchema();

    expect(upgraded).toEqual(fresh);
    expect(oldLike).toEqual({ value: 1, visitor_hash: null, scroll_depth: null });
  });

  it('keeps only the indexes the queries use', async () => {
    await resetDb();
    const { indexes, tables } = await describeSchema();

    expect(indexes).toEqual({
      idx_events_site_slug_time: ['site', 'slug', 'created_at DESC'],
      idx_events_site_time: ['site', 'created_at DESC'],
      idx_events_visitor: ['visitor_hash', 'slug'],
    });
    expect(Object.keys(tables)).toEqual(['events', 'notifications', 'page_stats', 'public_reports', 'salts', 'sites']);
  });

  it('uses idx_events_site_slug_time for single-page breakdown queries', async () => {
    await resetDb();
    const { results } = await env.DB.prepare(
      `EXPLAIN QUERY PLAN
      SELECT COUNT(*) FROM events
      WHERE site = ?1 AND created_at >= ?2 AND created_at < ?3 AND slug = ?4 AND type = 'view'`
    )
      .bind('example.com', '2026-12-01 00:00:00', '2026-12-20 00:00:00', 'hello')
      .all<{ detail: string }>();

    expect(results.some((row) => row.detail.includes('idx_events_site_slug_time'))).toBe(true);
  });

  it('ships no personal seed rows in schema.sql', async () => {
    await resetDb();
    const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM sites').first<{ n: number }>();
    expect(row?.n).toBe(0);
  });
});
