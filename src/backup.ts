import { sendBackupAlert } from './emails';
import { reportError } from './errors';
import { DAY_MS } from './report-dates';
import type { Env } from './types';

export const BACKUP_CRON = '*/5 * * * *';

const KEEP_DAILY = 14;
const KEEP_MONTHLY = 3;
const LATE_MS = 2 * DAY_MS;
// An unfinished backup that got no new part for this long starts again: its first rows are too old by then.
const KEEP_PARTS_MS = 7 * DAY_MS;
// A free Worker has 10 ms of computing time in one run, and this many rows take about 4 ms.
const PART_ROWS = 1500;
const DAILY_KEY = /^daily\/\d{4}-\d{2}-\d{2}\.sql\.gz$/;
const MONTHLY_KEY = /^monthly\/\d{4}-\d{2}\.sql\.gz$/;
const PARTS = 'parts/';
const PART_KEY = /^parts\/(\d{4}-\d{2}-\d{2})\/\d{4}\.sql\.gz$/;
// R2 deletes at most this many files in one call.
const DELETE_LIMIT = 1000;
// A run on the paid plan can make 10,000 calls, so it could not join more. The part numbers have four digits.
const MAX_PARTS = 10_000;
const REQUIRED_TABLES = ['events', 'page_stats', 'sites'];
// The backup has these tables without their rows. A saved salt could turn a visitor hash back into a person,
// and the public reports are made again from the events.
const TABLES_WITHOUT_ROWS = ['salts', 'public_reports'];

interface SchemaObject {
  name: string;
  sql: string;
  /** A JSON list; empty for an index. */
  columns: string;
}

/** What a part saved last. The next run goes on from here. */
interface Position {
  schema: string;
  table: string;
  row: number;
  done: boolean;
  /** Missing in a part that an older version saved. */
  savedAt?: string;
}

interface Row {
  position: number;
  id: number;
  line: string;
}

const quoteName = (name: string) => `"${name.replaceAll('"', '""')}"`;
const sqlLines = (objects: SchemaObject[]) => objects.map(({ sql }) => `${sql};\n`).join('');

async function readSchema(db: D1Database) {
  const { results: objects } = await db
    .prepare(
      `SELECT name, sql, (SELECT json_group_array(name) FROM pragma_table_info(schema.name) WHERE schema.type = 'table') AS columns
      FROM sqlite_master AS schema
      WHERE sql IS NOT NULL AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' ORDER BY name`,
    )
    .all<SchemaObject>();
  const tables = objects.filter(({ columns }) => columns !== '[]');
  const missing = REQUIRED_TABLES.filter((name) => !tables.some((table) => table.name === name));
  if (missing.length > 0) {
    throw new Error(`the database has no table ${missing.join(', ')}`);
  }

  const indexes = objects.filter((object) => !tables.includes(object));
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sqlLines(objects)));
  return { tables, indexes, id: [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('') };
}

/** One query for all tables, so rows that belong together are from the same moment in a small database. */
async function readRows(db: D1Database, tables: SchemaObject[], last: Position | null): Promise<Row[]> {
  const position = last ? tables.findIndex(({ name }) => name === last.table) : 0;
  const selects = tables.slice(position).flatMap(({ name, columns }, index) => {
    if (TABLES_WITHOUT_ROWS.includes(name.toLowerCase())) {
      return [];
    }

    const values = (JSON.parse(columns) as string[]).map((column) => `quote(${quoteName(column)})`).join(` || ',' || `);
    const after = last && index === 0 ? `WHERE rowid > ${last.row}` : '';
    return `SELECT * FROM (SELECT ${position + index} AS position, rowid AS id,
      ${`'INSERT INTO ${quoteName(name)} VALUES('`} || ${values} || ');' AS line
      FROM ${quoteName(name)} ${after} ORDER BY rowid LIMIT ${PART_ROWS})`;
  });
  const { results } = await db
    .prepare(`${selects.join(' UNION ALL ')} ORDER BY position, id LIMIT ${PART_ROWS}`)
    .all<Row>();
  return results;
}

async function compress(text: string): Promise<ArrayBuffer> {
  return new Response(new Response(text).body!.pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
}

interface StoredFile {
  key: string;
  size: number;
}

/** The files with a name that Pagepulse gives, oldest first. */
async function listFiles(bucket: R2Bucket, prefix: string, pattern: RegExp): Promise<StoredFile[]> {
  const files: StoredFile[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix, cursor });
    files.push(...page.objects.filter(({ key }) => pattern.test(key)));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);

  return files;
}

async function deleteFiles(bucket: R2Bucket, files: StoredFile[]): Promise<void> {
  for (let start = 0; start < files.length; start += DELETE_LIMIT) {
    await bucket.delete(files.slice(start, start + DELETE_LIMIT).map(({ key }) => key));
  }
}

/** Joined gzip files are one valid gzip file, so the Worker does not have to open the parts. */
async function join(bucket: R2Bucket, parts: StoredFile[], target: string): Promise<StoredFile> {
  const { readable, writable } = new FixedLengthStream(parts.reduce((sum, { size }) => sum + size, 0));
  const write = async () => {
    try {
      for (const { key } of parts) {
        const part = await bucket.get(key);
        if (!part) {
          throw new Error('a part of the backup is missing');
        }

        await part.body.pipeTo(writable, { preventClose: true });
      }

      await writable.close();
    } catch (error) {
      await writable.abort(error).catch(() => {});
      throw error;
    }
  };
  const [file] = await Promise.all([bucket.put(target, readable, { httpMetadata: { contentType: 'application/gzip' } }), write()]);
  return file;
}

async function deleteOld(bucket: R2Bucket, prefix: string, pattern: RegExp, keep: number): Promise<void> {
  const files = await listFiles(bucket, prefix, pattern);
  await deleteFiles(bucket, files.slice(0, -keep));
}

/**
 * One small step: save the next part, or join the parts when all are there. Returns the day of the backup that
 * is ready. A large database needs more than a day, so a backup goes on after midnight and keeps its first day.
 */
async function nextStep(db: D1Database, bucket: R2Bucket, now: Date): Promise<string | null> {
  const today = now.toISOString().slice(0, 10);
  if (await bucket.head(`daily/${today}.sql.gz`)) {
    return today;
  }

  const found = await listFiles(bucket, PARTS, PART_KEY);
  const lastPart = found.length > 0 ? await bucket.head(found[found.length - 1].key) : null;
  const day = lastPart ? PART_KEY.exec(lastPart.key)![1] : today;
  const parts = found.filter(({ key }) => key.startsWith(`${PARTS}${day}/`));
  const last = lastPart ? (JSON.parse(lastPart.customMetadata!.position) as Position) : null;
  if (last?.done) {
    const dailyKey = `daily/${day}.sql.gz`;
    const monthlyKey = `monthly/${day.slice(0, 7)}.sql.gz`;
    // When the file is there, only the deletion of the parts failed, and the first parts can be gone.
    if (!(await bucket.head(dailyKey))) {
      // The parts are read only once, because a run may only make a limited number of calls.
      const source = (await bucket.head(monthlyKey)) ? parts : [await join(bucket, parts, monthlyKey)];
      await join(bucket, source, dailyKey);
    }

    await deleteOld(bucket, 'daily/', DAILY_KEY, KEEP_DAILY);
    await deleteOld(bucket, 'monthly/', MONTHLY_KEY, KEEP_MONTHLY);
    await deleteFiles(bucket, found);
    return day;
  }

  const schema = await readSchema(db);
  const isOld = last && now.getTime() - Date.parse(last.savedAt ?? day) >= KEEP_PARTS_MS;
  if (last && (isOld || last.schema !== schema.id)) {
    // The next run starts again. The schema is another one when an update changed the tables in between.
    await deleteFiles(bucket, found);
    return null;
  }

  if (parts.length >= MAX_PARTS) {
    throw new Error('the database is too large for a backup');
  }

  const rows = await readRows(db, schema.tables, last);
  const done = rows.length < PART_ROWS;
  const end = rows.at(-1);
  const position: Position = {
    schema: schema.id,
    table: end ? schema.tables[end.position].name : (last?.table ?? schema.tables[0].name),
    row: end?.id ?? last?.row ?? 0,
    done,
    savedAt: now.toISOString(),
  };
  const text = [
    last ? '' : sqlLines(schema.tables),
    ...rows.map(({ line }) => `${line}\n`),
    done ? sqlLines(schema.indexes) : '',
  ].join('');
  const key = `${PARTS}${day}/${String(parts.length).padStart(4, '0')}.sql.gz`;
  await bucket.put(key, await compress(text), { customMetadata: { position: JSON.stringify(position) } });
  return null;
}

/**
 * Remembers in the database when the backups last made progress, so the owner hears about a run that the platform
 * stopped and about storage that does not answer. After a break of the backups, the time starts again.
 */
async function checkIn(db: D1Database, now: Date): Promise<{ since: string; day: string | null }> {
  const row = await db
    .prepare(
      `INSERT INTO notifications (site, kind, claimed_at, sent_at) VALUES ('', 'backup-state', ?1, ?1)
      ON CONFLICT(site, kind) DO UPDATE SET
        claimed_at = CASE WHEN sent_at < ?2 THEN ?1 ELSE claimed_at END, sent_at = ?1
      RETURNING claimed_at AS since, sent_period AS day`,
    )
    .bind(now.toISOString(), new Date(now.getTime() - LATE_MS).toISOString())
    .first<{ since: string; day: string | null }>();
  return row!;
}

/** Saves one backup a day (UTC) in small steps, and keeps the first one of each month for longer. */
export async function runBackup(env: Env, clock: () => Date = () => new Date()): Promise<void> {
  const bucket = env.BACKUPS;
  if (!bucket) {
    return;
  }

  try {
    const now = clock();
    const { since, day } = await checkIn(env.DB, now);
    if (since < new Date(now.getTime() - LATE_MS).toISOString()) {
      await sendBackupAlert(env, clock, day);
    }

    const ready = await nextStep(env.DB, bucket, now);
    // Each saved part counts, because the backup of a large database takes days.
    if (!ready || ready !== day) {
      await env.DB.prepare(
        "UPDATE notifications SET sent_period = COALESCE(?1, sent_period), claimed_at = ?2 WHERE site = '' AND kind = 'backup-state'",
      )
        .bind(ready, now.toISOString())
        .run();
    }
  } catch (error) {
    console.error(`Problem with the backup: ${error instanceof Error ? error.message : 'unknown error'}`);
    reportError(error, 'backup');
  }
}
