import { sendBackupAlert } from './emails';
import { DAY_MS } from './report-dates';
import type { Env } from './types';

/** Apart from the emails, because a free Worker has little time and few queries in one run. */
export const BACKUP_CRON = '30 * * * *';

const KEEP_DAILY = 14;
const KEEP_MONTHLY = 3;
const LATE_DAYS = 2;
const LIST_ATTEMPTS = 3;
const PAGE_ROWS = 5000;
const DAILY_KEY = /^daily\/(\d{4}-\d{2}-\d{2})\.sql\.gz$/;
const MONTHLY_KEY = /^monthly\/(\d{4}-\d{2})\.sql\.gz$/;
// A saved salt could turn a visitor hash back into a person, so the backup has the table without its rows.
const TABLES_WITHOUT_ROWS = ['salts'];

interface Table {
  name: string;
  sql: string;
  /** A JSON list; empty for an index. */
  columns: string;
}

const quoteName = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** The database writes the INSERT lines, which costs the Worker almost no computing time. */
async function* insertLines(db: D1Database, { name, columns }: Table): AsyncGenerator<string> {
  const values = (JSON.parse(columns) as string[]).map((column) => `quote(${quoteName(column)})`).join(` || ',' || `);
  const page = db.prepare(
    `SELECT rowid AS id, ${values} AS row_values FROM ${quoteName(name)} WHERE rowid > ?1 ORDER BY rowid LIMIT ${PAGE_ROWS}`,
  );
  for (let after = 0, more = true; more; ) {
    const { results } = await page.bind(after).all<{ id: number; row_values: string }>();
    if (results.length > 0) {
      yield results.map((row) => `INSERT INTO ${quoteName(name)} VALUES(${row.row_values});\n`).join('');
      after = results[results.length - 1].id;
    }

    more = results.length === PAGE_ROWS;
  }
}

/** The whole database as SQL. Only an empty database accepts it, so it can never overwrite data. */
async function* dump(db: D1Database): AsyncGenerator<string> {
  const { results: objects } = await db
    .prepare(
      `SELECT name, sql, (SELECT json_group_array(name) FROM pragma_table_info(schema.name) WHERE schema.type = 'table') AS columns
      FROM sqlite_master AS schema
      WHERE sql IS NOT NULL AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' ORDER BY type = 'table' DESC, name`,
    )
    .all<Table>();
  const tables = objects.filter(({ columns }) => columns !== '[]');
  if (tables.length === 0) {
    throw new Error('the database has no tables');
  }

  yield tables.map(({ sql }) => `${sql};\n`).join('');
  for (const table of tables) {
    if (!TABLES_WITHOUT_ROWS.includes(table.name)) {
      yield* insertLines(db, table);
    }
  }

  yield objects
    .filter((object) => !tables.includes(object))
    .map(({ sql }) => `${sql};\n`)
    .join('');
}

async function compress(parts: AsyncGenerator<string>): Promise<ArrayBuffer> {
  const encoder = new TextEncoder();
  const { readable, writable } = new CompressionStream('gzip');
  const compressed = new Response(readable).arrayBuffer();
  const write = async () => {
    const writer = writable.getWriter();
    try {
      for await (const part of parts) {
        await writer.write(encoder.encode(part));
      }

      await writer.close();
    } catch (error) {
      await writer.abort(error);
      throw error;
    }
  };
  const [result] = await Promise.all([compressed, write()]);
  return result;
}

async function keysOf(bucket: R2Bucket, prefix: string, pattern: RegExp): Promise<string[]> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const { objects } = await bucket.list({ prefix });
      return objects.map(({ key }) => key).filter((key) => pattern.test(key));
    } catch (error) {
      if (attempt === LIST_ATTEMPTS) {
        throw error;
      }
    }
  }
}

function logProblem(error: unknown): void {
  console.error(`Problem with the backup: ${error instanceof Error ? error.message : 'unknown error'}`);
}

/** Saves one backup a day (UTC), and keeps the first one of each month for longer. */
export async function runBackup(env: Env, clock: () => Date = () => new Date()): Promise<void> {
  const bucket = env.BACKUPS;
  if (!bucket) {
    return;
  }

  const now = clock();
  const today = now.toISOString().slice(0, 10);
  let daily: string[];
  try {
    daily = await keysOf(bucket, 'daily/', DAILY_KEY);
  } catch (error) {
    logProblem(error);
    await sendBackupAlert(env, clock, 'unknown');
    return;
  }

  const todayKey = `daily/${today}.sql.gz`;
  if (daily.includes(todayKey)) {
    return;
  }

  // Before the new try, because a run that the platform stops cannot report anything.
  const newest = daily.at(-1)?.match(DAILY_KEY)?.[1];
  const late = new Date(now.getTime() - LATE_DAYS * DAY_MS).toISOString().slice(0, 10);
  if (newest && newest < late) {
    await sendBackupAlert(env, clock, { day: newest });
  }

  try {
    const file = await compress(dump(env.DB));
    const options = { httpMetadata: { contentType: 'application/gzip' } };
    const monthly = await keysOf(bucket, 'monthly/', MONTHLY_KEY);
    const monthKey = `monthly/${today.slice(0, 7)}.sql.gz`;
    if (!monthly.includes(monthKey)) {
      await bucket.put(monthKey, file, options);
      monthly.push(monthKey);
    }

    // Last, because this file tells the next runs that the day is done.
    await bucket.put(todayKey, file, options);
    const old = [...[...daily, todayKey].slice(0, -KEEP_DAILY), ...monthly.slice(0, -KEEP_MONTHLY)];
    if (old.length > 0) {
      await bucket.delete(old);
    }
  } catch (error) {
    logProblem(error);
    if (!newest) {
      await sendBackupAlert(env, clock, 'none');
    }
  }
}
