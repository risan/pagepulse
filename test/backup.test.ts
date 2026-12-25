import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gunzipSync } from 'node:zlib';
import { env } from 'cloudflare:test';
import { BACKUP_CRON, runBackup } from '../src/backup';
import worker from '../src/index';
import type { Env } from '../src/types';
import { resetDb } from './helpers';

const bucket = env.BACKUPS!;
const at = (date: string, time = '00:30') => new Date(`${date}T${time}:00Z`);
const FIVE_MINUTES = 5 * 60 * 1000;

/** The runs of one day, until the backup is ready. */
async function backUp(fake: Env, start: Date, runs = 8) {
  for (let run = 0; run < runs; run += 1) {
    await runBackup(fake, () => new Date(start.getTime() + run * FIVE_MINUTES));
  }
}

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

/** The backup fails, and the notifications still work. */
function failingDump(): D1Database {
  return {
    prepare: (sql: string) => {
      if (sql.includes('pragma_table_info')) {
        throw new Error('no database');
      }

      return env.DB.prepare(sql);
    },
  } as unknown as D1Database;
}

const state = () =>
  env.DB.prepare("SELECT sent_period, claimed_at FROM notifications WHERE kind = 'backup-state'").first();

async function keys(): Promise<string[]> {
  return (await bucket.list()).objects.map(({ key }) => key);
}

async function read(key: string): Promise<string> {
  const file = await bucket.get(key);
  return new TextDecoder().decode(gunzipSync(await file!.arrayBuffer()));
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
    await addViews(3100);
    // Imported rows can have an ID below 1.
    await env.DB.prepare(
      "INSERT INTO events (id, site, type, slug, path, source_group) VALUES (-5, 'example.com', 'view', 'old', '/', 'direct')",
    ).run();
    const tables = ['sites', 'page_stats', 'events'];
    const before = { schema: await objects(), rows: await Promise.all(tables.map(rows)) };
    const put = vi.spyOn(bucket, 'put');
    await backUp({ ...env, DB: env.DB, BACKUPS: bucket }, at('2026-12-24'));
    expect(put.mock.calls.filter(([key]) => key.startsWith('parts/'))).toHaveLength(3);
    const sql = await read('daily/2026-12-24.sql.gz');
    expect(await read('monthly/2026-12.sql.gz')).toBe(sql);

    await resetDb('SELECT 1');
    expect(await objects()).toEqual([]);
    const statements = sql.split(/;\n(?=INSERT|CREATE|$)/).filter(Boolean);
    for (let start = 0; start < statements.length; start += 500) {
      await env.DB.batch(statements.slice(start, start + 500).map((statement) => env.DB.prepare(statement)));
    }

    expect(await objects()).toEqual(before.schema);
    expect(await Promise.all(tables.map(rows))).toEqual(before.rows);
    expect(before.rows[2]).toHaveLength(3102);
  });

  it('is complete when the rows end with a full part', async () => {
    // With the site, the counter, the first event and the row of the backup itself, this makes 3,000 rows.
    await addViews(2996);
    await backUp(env, at('2026-12-24'));
    const sql = await read('daily/2026-12-24.sql.gz');
    expect(sql.match(/^INSERT/gm)).toHaveLength(3000);
    expect(sql).toContain('CREATE INDEX');
  });

  it('never holds the random values behind the visitor hashes', async () => {
    await env.DB.prepare('ALTER TABLE salts RENAME TO other').run();
    await env.DB.prepare('ALTER TABLE other RENAME TO Salts').run();
    await backUp(env, at('2026-12-24'));
    const sql = await read('daily/2026-12-24.sql.gz');
    expect(sql).toMatch(/CREATE TABLE "?Salts/);
    expect(sql).not.toContain('secret-salt');
  });

  it('goes on after a failure, is made once a day, and leaves no parts', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await backUp({ ...env, DB: failingDump(), BACKUPS: bucket }, at('2026-12-24'), 2);
    expect(await keys()).toEqual([]);
    expect(log).toHaveBeenCalledWith('Problem with the backup: no database');

    await backUp(env, at('2026-12-24', '01:30'));
    expect(await keys()).toEqual(['daily/2026-12-24.sql.gz', 'monthly/2026-12.sql.gz']);
    const put = vi.spyOn(bucket, 'put');
    await backUp({ ...env, DB: env.DB, BACKUPS: bucket }, at('2026-12-24', '05:30'));
    expect(put).not.toHaveBeenCalled();
  });

  it('starts again when an update changes the tables in between', async () => {
    await addViews(2000);
    await backUp(env, at('2026-12-24'), 1);
    await env.DB.prepare('ALTER TABLE events ADD COLUMN extra TEXT').run();
    await backUp(env, at('2026-12-24', '01:30'));
    const sql = await read('daily/2026-12-24.sql.gz');
    expect(sql.match(/CREATE TABLE events/g)).toHaveLength(1);
    expect(sql).toContain('extra TEXT');
  });

  it('goes on after midnight under its first day, then makes the one of the new day', async () => {
    await addViews(2000);
    await backUp(env, at('2026-12-23', '23:55'), 1);
    expect(await keys()).toEqual(['parts/2026-12-23/0000.sql.gz']);
    await backUp(env, at('2026-12-24', '00:00'), 2);
    expect(await keys()).toEqual(['daily/2026-12-23.sql.gz', 'monthly/2026-12.sql.gz']);
    expect((await read('daily/2026-12-23.sql.gz')).match(/^INSERT INTO "events"/gm)).toHaveLength(2001);
    expect(await read('monthly/2026-12.sql.gz')).toBe(await read('daily/2026-12-23.sql.gz'));
    expect(await state()).toEqual({ sent_period: '2026-12-23', claimed_at: '2026-12-24T00:05:00.000Z' });
    await backUp(env, at('2026-12-24', '00:10'));
    expect(await keys()).toEqual(['daily/2026-12-23.sql.gz', 'daily/2026-12-24.sql.gz', 'monthly/2026-12.sql.gz']);
    expect(await state()).toMatchObject({ sent_period: '2026-12-24' });
  });

  /** The last part, as an older version saved it. */
  async function removeTime() {
    const [{ key }] = (await bucket.list()).objects;
    const part = (await bucket.get(key))!;
    const { savedAt: _time, ...position } = JSON.parse(part.customMetadata!.position);
    await bucket.put(key, await part.arrayBuffer(), { customMetadata: { position: JSON.stringify(position) } });
  }

  describe.each([
    ['a part', async () => {}],
    ['a part of an older version', removeTime],
  ])('after %s', (_part, change) => {
    it.each([
      ['goes on when it is six days old', '2026-12-16', ['daily/2026-12-10.sql.gz', 'daily/2026-12-16.sql.gz']],
      ['starts again when it is a week old', '2026-12-17', ['daily/2026-12-17.sql.gz']],
    ])('%s', async (_name, next, daily) => {
      await addViews(2000);
      await backUp(env, at('2026-12-10', '00:00'), 1);
      await change();
      await backUp(env, at(next, '00:00'));
      expect(await keys()).toEqual([...daily, 'monthly/2026-12.sql.gz']);
      expect((await read(daily[0])).match(/CREATE TABLE events/g)).toHaveLength(1);
    });
  });

  it('keeps a finished file when only some of its parts were deleted', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await addViews(4000);
    const remove = vi.spyOn(bucket, 'delete').mockRejectedValueOnce(new Error('no answer'));
    const get = vi.spyOn(bucket, 'get');
    const fake = { ...env, DB: env.DB, BACKUPS: bucket };
    await backUp(fake, at('2026-12-23'), 4);
    expect(remove).toHaveBeenCalledOnce();
    // Each part once for the monthly file, which is then the source of the daily one.
    expect(get.mock.calls.map(([key]) => key)).toEqual([
      ...['0000', '0001', '0002'].map((part) => `parts/2026-12-23/${part}.sql.gz`),
      'monthly/2026-12.sql.gz',
    ]);

    const finished = await read('daily/2026-12-23.sql.gz');
    await bucket.delete('parts/2026-12-23/0000.sql.gz');
    await backUp(fake, at('2026-12-24'), 1);
    expect(await keys()).toEqual(['daily/2026-12-23.sql.gz', 'monthly/2026-12.sql.gz']);
    expect(await read('daily/2026-12-23.sql.gz')).toBe(finished);
    expect(await state()).toMatchObject({ sent_period: '2026-12-23' });
  });

  it('fails, so the alarm comes, when the database needs too many parts', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await addViews(2000);
    await backUp(env, at('2026-12-24'), 1);
    const [first] = (await bucket.list()).objects;
    const objects = Array<R2Object>(10_000).fill(first);
    vi.spyOn(bucket, 'list').mockResolvedValueOnce({ objects, truncated: false, delimitedPrefixes: [] });
    const put = vi.spyOn(bucket, 'put');
    await backUp({ ...env, DB: env.DB, BACKUPS: bucket }, at('2026-12-24', '00:35'), 1);
    expect(log).toHaveBeenCalledWith('Problem with the backup: the database is too large for a backup');
    expect(put).not.toHaveBeenCalled();
    expect(await state()).toMatchObject({ claimed_at: '2026-12-24T00:30:00.000Z' });
  });

  it('takes as many days as a large database needs, without an alarm', async () => {
    const { fake, sent } = mailEnv();
    await addViews(15_000);
    for (let date = 1; date <= 10; date += 1) {
      await backUp(fake, at(`2026-12-${String(date).padStart(2, '0')}`), 1);
    }

    expect((await keys()).at(-1)).toBe('parts/2026-12-01/0009.sql.gz');
    await backUp(fake, at('2026-12-11'), 2);
    expect((await read('daily/2026-12-01.sql.gz')).match(/^INSERT INTO "events"/gm)).toHaveLength(15_001);
    expect(sent).toHaveLength(0);
  });

  it('handles more parts than R2 lists or deletes in one call, and leaves other files alone', async () => {
    const position = JSON.stringify({ schema: 'x', table: 'events', row: 1, done: false, savedAt: '2026-12-01T00:00:00Z' });
    const part = (index: number) => `parts/2026-12-01/${String(index).padStart(4, '0')}.sql.gz`;
    await Promise.all(
      Array.from({ length: 1001 }, (_, index) => bucket.put(part(index), 'x', { customMetadata: { position } })),
    );
    await bucket.put('parts/z-notes.txt', 'x');
    const remove = vi.spyOn(bucket, 'delete');
    await backUp({ ...env, DB: env.DB, BACKUPS: bucket }, at('2026-12-24'));
    expect(remove.mock.calls.map(([names]) => names.length)).toEqual([1000, 1, 1]);
    expect(await keys()).toEqual(['daily/2026-12-24.sql.gz', 'monthly/2026-12.sql.gz', 'parts/z-notes.txt']);
  });

  it('keeps 14 daily and 3 monthly files, and never deletes other files', async () => {
    await bucket.put('daily/my-own-file.txt', 'x');
    for (let date = 1; date <= 14; date += 1) {
      await bucket.put(`daily/2026-12-${String(date).padStart(2, '0')}.sql.gz`, 'x');
    }

    for (const month of ['09', '10', '11']) {
      await bucket.put(`monthly/2026-${month}.sql.gz`, 'x');
    }

    await backUp(env, at('2026-12-15'));
    const all = await keys();
    expect(all.filter((key) => key.startsWith('monthly/'))).toEqual(
      ['10', '11', '12'].map((month) => `monthly/2026-${month}.sql.gz`),
    );
    expect(all.filter((key) => key.startsWith('daily/2'))).toEqual(
      Array.from({ length: 14 }, (_, index) => `daily/2026-12-${String(index + 2).padStart(2, '0')}.sql.gz`),
    );
    expect(all).toContain('daily/my-own-file.txt');
  });

  it('saves nothing and deletes nothing when a table is missing', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await bucket.put('daily/2026-12-01.sql.gz', 'x');
    await env.DB.prepare('DROP TABLE events').run();
    await backUp(env, at('2026-12-24'));
    expect(await keys()).toEqual(['daily/2026-12-01.sql.gz']);
    expect(log).toHaveBeenCalledWith('Problem with the backup: the database has no table events');
  });

  it('does nothing without a bucket', async () => {
    await backUp({ ...env, DB: env.DB, BACKUPS: undefined }, at('2026-12-24'));
    expect(await keys()).toEqual([]);
    expect((await env.DB.prepare('SELECT * FROM notifications').all()).results).toEqual([]);
  });
});

describe('the backup email', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  /** One run every 12 hours. */
  async function runDays(fake: Env, from: string, days: number) {
    for (let run = 0; run < days * 2; run += 1) {
      await runBackup(fake, () => new Date(at(from).getTime() + run * 12 * 60 * 60 * 1000));
    }
  }

  it('comes after two days without a backup, and at most once a week', async () => {
    const { fake, sent } = mailEnv();
    await backUp(fake, at('2026-12-20'));
    fake.DB = failingDump();
    await runDays(fake, '2026-12-21', 1);
    expect(sent).toHaveLength(0);
    await runDays(fake, '2026-12-22', 7);
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe('Your Pagepulse backups do not work');
    expect(sent[0].text).toContain('The last backup of your database is from Dec 20.');
    await runDays(fake, '2026-12-29', 1);
    expect(sent).toHaveLength(2);
  });

  it('comes when the platform stops each run, or the storage never answers', async () => {
    const list = () => Promise.reject(new Error('no bucket'));
    const { fake, sent } = mailEnv({ BACKUPS: { list, head: list } as unknown as R2Bucket });
    await runDays(fake, '2026-12-20', 2);
    expect(sent).toHaveLength(0);
    await runDays(fake, '2026-12-22', 2);
    expect(sent.map(({ text }) => text).join()).toContain('Your database has no backup yet.');
  });

  it('does not come when all is well, or when backups start again after a break', async () => {
    const { fake, sent } = mailEnv();
    await backUp(fake, at('2026-11-01'));
    await backUp(fake, at('2026-12-24'));
    expect(await keys()).toContain('daily/2026-12-24.sql.gz');
    await backUp(fake, at('2026-12-25'));
    expect(sent).toHaveLength(0);
  });
});

describe('the backup timer', () => {
  it('is separate from the timer of the emails', async () => {
    const { fake, sent } = mailEnv();
    await worker.scheduled({ cron: BACKUP_CRON } as ScheduledController, fake);
    expect(sent).toHaveLength(0);
    expect((await keys())[0]).toMatch(/^parts\//);
  });

  it('still sends the emails when an install without backups uses the same time', async () => {
    const { fake, sent } = mailEnv({ BACKUPS: undefined });
    await worker.scheduled({ cron: BACKUP_CRON } as ScheduledController, fake);
    expect(sent.map(({ subject }) => subject.split(':')[0])).toEqual(['Weekly report']);
  });
});
