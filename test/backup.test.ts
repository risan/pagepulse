import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:test';
import deployScript from '../scripts/deploy-with-backups.mjs?raw';
import { BACKUP_CRON, runBackup } from '../src/backup';
import worker from '../src/index';
import type { Env } from '../src/types';
import { resetDb } from './helpers';

const bucket = env.BACKUPS!;
const day = (date: string, time = '00:30') => () => new Date(`${date}T${time}:00Z`);

/** Without a real mail service. */
function mailEnv(overrides: Partial<Env> = {}) {
  const sent: { subject: string; text: string }[] = [];
  const fake: Env = {
    ...env,
    DB: env.DB,
    BACKUPS: bucket,
    EMAIL: { send: async (message: { subject: string; text: string }) => sent.push(message) } as unknown as SendEmail,
    REPORT_EMAIL: 'owner@example.com',
    REPORT_FROM: 'pagepulse@example.com',
    ...overrides,
  };
  return { fake, sent };
}

const brokenDb = { prepare: () => { throw new Error('no database'); } } as unknown as D1Database;

/** The backup fails, and the notifications still work. */
function failingDump(): D1Database {
  return {
    prepare: (sql: string) => (sql.includes('pragma_table_info') ? brokenDb.prepare(sql) : env.DB.prepare(sql)),
  } as unknown as D1Database;
}

async function keys(): Promise<string[]> {
  return (await bucket.list()).objects.map(({ key }) => key);
}

async function read(key: string): Promise<string> {
  const file = await bucket.get(key);
  return new Response(file!.body.pipeThrough(new DecompressionStream('gzip'))).text();
}

const rows = async (table: string) => (await env.DB.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()).results;
const objects = async () =>
  (
    await env.DB.prepare(
      "SELECT type, name, sql FROM sqlite_master WHERE name NOT GLOB '_cf_*' AND name NOT GLOB 'sqlite_*' ORDER BY type, name",
    ).all()
  ).results;

async function addViews(count: number) {
  await env.DB.prepare(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?1)
    INSERT INTO events (site, type, slug, path, source_group, visitor_hash) SELECT 'example.com', 'view', 'p' || i, '/', 'direct', 'h' FROM n`,
  )
    .bind(count)
    .run();
}

beforeEach(async () => {
  await resetDb();
  const old = await keys();
  if (old.length > 0) {
    await bucket.delete(old);
  }

  await env.DB.batch([
    env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('example.com', ?1, 'example.com')").bind("Jane's \"blog\"; 日本 🎉\nnext"),
    env.DB.prepare("INSERT INTO page_stats (site, slug, views, likes) VALUES ('example.com', 'a', 7, 2)"),
    env.DB.prepare("INSERT INTO salts (day, salt) VALUES ('2026-12-24', 'secret-salt')"),
    env.DB.prepare("INSERT INTO events (site, type, slug, path, source_group, engaged_ms) VALUES ('example.com', 'view', 'a', '/a', 'direct', 1500)"),
  ]);
});

afterEach(() => vi.restoreAllMocks());

describe('the daily backup', () => {
  it('can be restored into an empty database with all tables, indexes and rows', async () => {
    await addViews(5001);
    const tables = ['sites', 'page_stats', 'events', 'notifications'];
    const before = { schema: await objects(), rows: await Promise.all(tables.map(rows)) };
    await runBackup(env, day('2026-12-24'));
    const sql = await read('daily/2026-12-24.sql.gz');

    await resetDb('SELECT 1');
    expect(await objects()).toEqual([]);
    const statements = sql.split(/;\n(?=INSERT|CREATE|$)/).filter(Boolean);
    for (let start = 0; start < statements.length; start += 500) {
      await env.DB.batch(statements.slice(start, start + 500).map((statement) => env.DB.prepare(statement)));
    }

    expect(await objects()).toEqual(before.schema);
    expect(await Promise.all(tables.map(rows))).toEqual(before.rows);
    expect(before.rows[2]).toHaveLength(5002);
  });

  it('never holds the random values behind the visitor hashes', async () => {
    await runBackup(env, day('2026-12-24'));
    const sql = await read('daily/2026-12-24.sql.gz');
    expect(sql).toContain('CREATE TABLE salts');
    expect(sql).not.toContain('secret-salt');
  });

  it('is made once a day, and tried again in the next hour after a failure', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await runBackup({ ...env, DB: brokenDb }, day('2026-12-24'));
    expect(await keys()).toEqual([]);
    expect(log).toHaveBeenCalledWith('Problem with the backup: no database');

    await runBackup(env, day('2026-12-24', '01:30'));
    expect(await keys()).toEqual(['daily/2026-12-24.sql.gz', 'monthly/2026-12.sql.gz']);
    const put = vi.spyOn(bucket, 'put');
    await runBackup({ ...env, BACKUPS: bucket }, day('2026-12-24', '02:30'));
    expect(put).not.toHaveBeenCalled();
  });

  it('keeps 14 daily and 3 monthly files, and never deletes other files', async () => {
    await bucket.put('daily/my-own-file.txt', 'x');
    for (let at = Date.UTC(2026, 7, 20); at <= Date.UTC(2026, 11, 24); at += 24 * 60 * 60 * 1000) {
      await runBackup(env, () => new Date(at));
    }

    const all = await keys();
    expect(all.filter((key) => key.startsWith('monthly/'))).toEqual(['10', '11', '12'].map((month) => `monthly/2026-${month}.sql.gz`));
    expect(all.filter((key) => key.endsWith('.sql.gz') && key.startsWith('daily/'))).toEqual(
      Array.from({ length: 14 }, (_, index) => `daily/2026-12-${11 + index}.sql.gz`),
    );
    expect(all).toContain('daily/my-own-file.txt');
  });

  it('keeps the old files when a backup fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (let date = 1; date <= 14; date += 1) {
      await bucket.put(`daily/2026-12-${String(date).padStart(2, '0')}.sql.gz`, 'x');
    }

    await runBackup({ ...env, DB: brokenDb }, day('2026-12-15'));
    expect(await keys()).toHaveLength(14);
  });

  it('does nothing without a bucket', async () => {
    await runBackup({ ...env, DB: brokenDb, BACKUPS: undefined }, day('2026-12-24'));
    expect(await keys()).toEqual([]);
  });
});

describe('the backup email', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('comes after two missed days, and at most once a week', async () => {
    const { fake, sent } = mailEnv({ DB: failingDump() });
    await bucket.put('daily/2026-12-20.sql.gz', 'x');
    await runBackup(fake, day('2026-12-22'));
    expect(sent).toHaveLength(0);
    await runBackup(fake, day('2026-12-23'));
    await runBackup(fake, day('2026-12-23', '01:30'));
    await runBackup(fake, day('2026-12-29'));
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe('Your Pagepulse backups do not work');
    expect(sent[0].text).toContain('The last backup of your database is from Dec 20.');
    await runBackup(fake, day('2026-12-30'));
    expect(sent).toHaveLength(2);
  });

  it('comes at once when the first backup fails', async () => {
    const { fake, sent } = mailEnv({ DB: failingDump() });
    await runBackup(fake, day('2026-12-24'));
    expect(sent.map(({ text }) => text).join()).toContain('Your database has no backup yet.');
  });

  it('comes when the storage does not answer, but not after one short problem', async () => {
    const list = vi.fn().mockRejectedValue(new Error('no bucket'));
    const { fake, sent } = mailEnv({ BACKUPS: { list } as unknown as R2Bucket });
    await runBackup(fake, day('2026-12-24'));
    expect(sent[0].text).toContain('cannot open the storage of your backups');

    const flaky = vi.fn().mockRejectedValueOnce(new Error('busy')).mockResolvedValue({ objects: [{ key: 'daily/2026-12-24.sql.gz' }] });
    const second = mailEnv({ BACKUPS: { list: flaky } as unknown as R2Bucket });
    await env.DB.prepare('DELETE FROM notifications').run();
    await runBackup(second.fake, day('2026-12-24'));
    expect(second.sent).toHaveLength(0);
  });

  it('does not come when all is well', async () => {
    const { fake, sent } = mailEnv();
    await runBackup(fake, day('2026-12-24'));
    expect(sent).toHaveLength(0);
  });
});

describe('the backup timer', () => {
  it('is separate from the timer of the emails', async () => {
    const { fake, sent } = mailEnv();
    await worker.scheduled({ cron: BACKUP_CRON } as ScheduledController, fake);
    expect(sent).toHaveLength(0);
    expect(await keys()).toHaveLength(2);
  });

  it('is the one that the deploy script adds', () => {
    expect(deployScript).toContain(`'${BACKUP_CRON}'`);
  });
});
