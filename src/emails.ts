import { EFFECTIVE_SOURCE_GROUP_SQL, rankedSources } from './db';
import {
  backupEmail,
  spikeEmail,
  weeklyEmail,
  type EmailContent,
  type SiteWeek,
  type Spike,
  type WeekTotals,
} from './email-content';
import { daysBefore, dueWeek, type ReportWeek } from './email-dates';
import { reportError } from './errors';
import { DAY_MS, HOUR_MS } from './report-dates';
import type { Env, SourceGroup, TopPage } from './types';
import { randomHex, sqlDateTime } from './utils';

const CLAIM_MS = 30 * 60 * 1000;
const SPIKE_PAUSE_MS = 48 * 60 * 60 * 1000;
const BACKUP_ALERT_PAUSE_MS = 7 * DAY_MS;
const SPIKE_MIN_VIEWS = 50;
const SPIKE_FACTOR = 3;
const SPIKE_BASELINE_DAYS = 28;
const SPIKE_MIN_AGE_DAYS = 14;
const SAVE_ATTEMPTS = 3;
// A free Worker may run 50 queries at a time. The weekly email needs up to 9, the search for spikes 5,
// and each spike email up to 4 (one claim and three attempts to save). The rest follow an hour later.
const MAX_SPIKES_PER_RUN = 9;
const LIST_LENGTH = 5;
// More rows than shown, because hosts such as t.co and x.com become one name.
const SOURCE_ROWS = 500;
const ACTIVE_SITES = 'SELECT id FROM sites WHERE removed_at IS NULL';

interface Mailer {
  send(content: EmailContent): Promise<void>;
}

interface Job {
  db: D1Database;
  mailer: Mailer;
  /** Read again for each claim and each sent email, because sending takes time. */
  clock: () => Date;
  timeZone: string;
  dashboard?: string;
}

interface Notification {
  site: string;
  kind: 'weekly' | 'spike' | 'backup';
  /** Skip when this period or a later one was sent. */
  period?: string;
  /** Skip when an email was sent less than this long ago. */
  pauseMs?: number;
}

/** Null unless the binding, the sender and the recipient are all set, so a new install sends nothing. */
function createMailer(env: Env): Mailer | null {
  const { EMAIL: binding, REPORT_EMAIL: to, REPORT_FROM: from } = env;
  if (!binding || !to || !from) {
    return null;
  }

  return {
    async send(content) {
      try {
        await binding.send({ from: { email: from, name: 'Pagepulse' }, to, ...content });
      } catch (error) {
        // The message can hold the address, which must stay out of the logs.
        const { code, name } = error as { code?: string; name?: string };
        throw new Error(`the mail service answered ${code ?? name ?? 'an unknown error'}`);
      }
    },
  };
}

/** One statement decides, so of two runs at the same time only one gets the token. */
async function claimNotification(
  { db, clock }: Job,
  { site, kind, period, pauseMs }: Notification,
): Promise<string | null> {
  const now = clock();
  const claimed = await db
    .prepare(
      `INSERT INTO notifications (site, kind, claim, claimed_at)
      SELECT ?1, ?2, ?3, ?4 WHERE ?1 = '' OR ?1 IN (${ACTIVE_SITES})
      ON CONFLICT(site, kind) DO UPDATE SET claim = excluded.claim, claimed_at = excluded.claimed_at
      WHERE (claim IS NULL OR claimed_at <= ?5)
        AND (?6 IS NULL OR sent_period IS NULL OR sent_period < ?6)
        AND (?7 IS NULL OR sent_at IS NULL OR sent_at <= ?7)
      RETURNING claim`,
    )
    .bind(
      site,
      kind,
      randomHex(16),
      now.toISOString(),
      new Date(now.getTime() - CLAIM_MS).toISOString(),
      period ?? null,
      pauseMs ? new Date(now.getTime() - pauseMs).toISOString() : null,
    )
    .first<{ claim: string }>();
  return claimed?.claim ?? null;
}

/** Without this, the next run sends the same email again, so one failed write is not the end. */
async function saveSent({ db, clock }: Job, { site, kind, period }: Notification, claim: string): Promise<void> {
  const statement = db
    .prepare(
      `UPDATE notifications SET claim = NULL, claimed_at = NULL, sent_period = ?4, sent_at = ?5
      WHERE site = ?1 AND kind = ?2 AND claim = ?3`,
    )
    .bind(site, kind, claim, period ?? null, clock().toISOString());
  for (let attempt = 1; ; attempt += 1) {
    try {
      await statement.run();
      return;
    } catch (error) {
      if (attempt === SAVE_ATTEMPTS) {
        throw new Error('it was sent, but saving that failed, so it can arrive again', { cause: error });
      }
    }
  }
}

/** Claims, sends and saves. Without an email to send, or after a failure, the claim is given back. */
async function sendOnce(
  job: Job,
  notification: Notification,
  compose: () => Promise<EmailContent | null>,
): Promise<void> {
  const claim = await claimNotification(job, notification);
  if (!claim) {
    return;
  }

  let sent = false;
  try {
    const content = await compose();
    if (content) {
      await job.mailer.send(content);
      sent = true;
    }
  } finally {
    if (!sent) {
      // When this fails too, the claim ends by itself after 30 minutes.
      await job.db
        .prepare(
          'UPDATE notifications SET claim = NULL, claimed_at = NULL WHERE site = ?1 AND kind = ?2 AND claim = ?3',
        )
        .bind(notification.site, notification.kind, claim)
        .run()
        .catch(() => {});
    }
  }

  if (sent) {
    await saveSent(job, notification, claim);
  }
}

interface PageRow extends TopPage {
  site: string;
}

interface SourceRow {
  site: string;
  referrer: string | null;
  source_group: SourceGroup;
  views: number;
}

interface SlotRow {
  site: string;
  slot: number;
  views: number;
}

/** For each active site: the most viewed pages, the sources with the most views, and the views between each two times. */
function detailQueries(db: D1Database, times: Date[]): D1PreparedStatement[] {
  const [from, end] = [times[0], times[times.length - 1]];
  const views = `FROM events WHERE site IN (${ACTIVE_SITES}) AND created_at >= ?1 AND created_at < ?2 AND type = 'view'`;
  const bounds = [sqlDateTime(from), sqlDateTime(end)];
  return [
    db
      .prepare(
        `SELECT site, slug, path, views FROM (
          SELECT site, slug, MAX(path) AS path, COUNT(*) AS views,
            ROW_NUMBER() OVER (PARTITION BY site ORDER BY COUNT(*) DESC, slug) AS position
          ${views} GROUP BY site, slug
        ) WHERE position <= ${LIST_LENGTH} ORDER BY site, position`,
      )
      .bind(...bounds),
    db
      .prepare(
        `SELECT site, referrer, source_group, views FROM (
          SELECT site, referrer, ${EFFECTIVE_SOURCE_GROUP_SQL} AS source_group, COUNT(*) AS views,
            ROW_NUMBER() OVER (PARTITION BY site ORDER BY COUNT(*) DESC, referrer) AS position
          ${views} AND source_group <> 'internal' GROUP BY 1, 2, 3
        ) WHERE position <= ${SOURCE_ROWS}`,
      )
      .bind(...bounds),
    db
      .prepare(
        `SELECT site, (SELECT MAX(key) FROM json_each(?3) WHERE value <= created_at) AS slot, COUNT(*) AS views
        ${views} GROUP BY 1, 2`,
      )
      .bind(...bounds, JSON.stringify(times.map(sqlDateTime))),
  ];
}

function siteDetails(id: string, slots: number, [pages, sources, views]: D1Result<unknown>[]) {
  const counted = (views.results as SlotRow[]).filter(({ site }) => site === id);
  return {
    pages: (pages.results as PageRow[]).filter(({ site }) => site === id),
    sources: rankedSources((sources.results as SourceRow[]).filter(({ site }) => site === id)).slice(0, LIST_LENGTH),
    views: Array.from({ length: slots }, (_, slot) => counted.find((row) => row.slot === slot)?.views ?? 0),
  };
}

const NO_TOTALS: WeekTotals = { views: 0, visitors: 0, likes: 0, hashed_views: 0 };

/** One batch reads one state of the database, so a site removed meanwhile is fully in or fully out. */
async function weekReport(db: D1Database, week: ReportWeek, timeZone: string): Promise<SiteWeek[]> {
  const days = [...daysBefore(week.to, 7, timeZone).reverse(), week.to];
  const [siteResult, totalResult, ...details] = await db.batch<unknown>([
    db.prepare('SELECT id, name, domain FROM sites WHERE removed_at IS NULL'),
    db
      .prepare(
        `SELECT site, created_at >= ?2 AS is_current,
          SUM(type = 'view') AS views,
          SUM(type = 'view' AND visitor_hash IS NOT NULL) AS hashed_views,
          COUNT(DISTINCT CASE WHEN type = 'view' THEN visitor_hash END) AS visitors,
          SUM(CASE WHEN type = 'like' THEN value ELSE 0 END) AS likes
        FROM events
        WHERE site IN (${ACTIVE_SITES}) AND created_at >= ?1 AND created_at < ?3 AND type IN ('view', 'like')
        GROUP BY site, is_current`,
      )
      .bind(sqlDateTime(week.previousFrom), sqlDateTime(week.from), sqlDateTime(week.to)),
    ...detailQueries(db, days),
  ]);
  const sites = siteResult.results as { id: string; name: string; domain: string }[];
  const totals = totalResult.results as (WeekTotals & { site: string; is_current: number })[];
  const find = (id: string, current: number) =>
    totals.find((row) => row.site === id && row.is_current === current) ?? NO_TOTALS;
  return sites
    .map((site) => {
      const { views, ...lists } = siteDetails(site.id, 7, details);
      return { ...site, ...lists, days: views, current: find(site.id, 1), previous: find(site.id, 0) };
    })
    .sort((a, b) => b.current.views - a.current.views || a.domain.localeCompare(b.domain));
}

async function sendWeekly(job: Job): Promise<void> {
  const week = dueWeek(job.clock(), job.timeZone);
  await sendOnce(job, { site: '', kind: 'weekly', period: week.first }, async () => {
    const sites = await weekReport(job.db, week, job.timeZone);
    return sites.length > 0 ? weeklyEmail(week, sites, job.timeZone, job.dashboard) : null;
  });
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length / 2;
  return sorted.length % 2 === 1 ? sorted[Math.floor(middle)] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Sites whose 24 hours up to `end` are far above their usual day, busiest first. */
async function findSpikes({ db, clock, timeZone }: Job, end: Date): Promise<Spike[]> {
  const from = new Date(end.getTime() - DAY_MS);
  const { results: busy } = await db
    .prepare(
      `SELECT * FROM (
        SELECT id, name, domain,
          (SELECT COUNT(*) FROM events
            WHERE site = sites.id AND type = 'view' AND created_at >= ?1 AND created_at < ?2) AS views,
          (SELECT created_at FROM events
            WHERE site = sites.id AND type = 'view' ORDER BY created_at LIMIT 1) AS first_view
        FROM sites WHERE removed_at IS NULL AND NOT EXISTS (
          SELECT 1 FROM notifications WHERE site = sites.id AND kind = 'spike' AND sent_at > ?3
        )
      ) WHERE views >= ${SPIKE_MIN_VIEWS} AND first_view <= ?4 ORDER BY views DESC`,
    )
    .bind(
      sqlDateTime(from),
      sqlDateTime(end),
      new Date(clock().getTime() - SPIKE_PAUSE_MS).toISOString(),
      sqlDateTime(new Date(end.getTime() - SPIKE_MIN_AGE_DAYS * DAY_MS)),
    )
    .all<{ id: string; name: string; domain: string; views: number; first_view: string }>();
  if (busy.length === 0) {
    return [];
  }

  const starts = daysBefore(from, SPIKE_BASELINE_DAYS, timeZone).map(sqlDateTime);
  const days = starts.map((start, index) => [start, index === 0 ? sqlDateTime(from) : starts[index - 1]]);
  const { results: usual } = await db
    .prepare(
      `SELECT site.value AS site, day.value ->> 1 AS end, (
        SELECT COUNT(*) FROM events WHERE events.site = site.value AND type = 'view'
          AND created_at >= day.value ->> 0 AND created_at < day.value ->> 1
      ) AS views
      FROM json_each(?1) AS site, json_each(?2) AS day`,
    )
    .bind(JSON.stringify(busy.map(({ id }) => id)), JSON.stringify(days))
    .all<{ site: string; end: string; views: number }>();
  const spikes = busy
    .map(({ first_view: firstView, ...site }) => {
      // Days that ended before the first view say nothing about a usual day.
      const known = usual.filter((day) => day.site === site.id && day.end > firstView);
      return { ...site, usual: median(known.map(({ views }) => views)) };
    })
    .filter((site) => site.views >= SPIKE_FACTOR * site.usual)
    .slice(0, MAX_SPIKES_PER_RUN);
  if (spikes.length === 0) {
    return [];
  }

  const hours = Array.from({ length: 25 }, (_, hour) => new Date(from.getTime() + hour * HOUR_MS));
  const details = await db.batch<unknown>(detailQueries(db, hours));
  return spikes.map((site) => {
    const { views, ...lists } = siteDetails(site.id, 24, details);
    return { ...site, ...lists, hours: views };
  });
}

async function sendSpikes(job: Job): Promise<void> {
  // Only full seconds: a view that arrives between two queries is then in none of them.
  const end = new Date(Math.floor(job.clock().getTime() / 1000) * 1000);
  for (const spike of await findSpikes(job, end)) {
    await logFailure('spike email', () =>
      sendOnce(job, { site: spike.id, kind: 'spike', pauseMs: SPIKE_PAUSE_MS }, async () =>
        spikeEmail(spike, end, job.timeZone, job.dashboard),
      ),
    );
  }
}

/** One failed email must not stop the others. */
async function logFailure(what: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error) {
    console.error(`Problem with the ${what}: ${error instanceof Error ? error.message : 'unknown error'}`);
    reportError(error, what);
  }
}

function createJob(env: Env, clock: () => Date): Job | null {
  const mailer = createMailer(env);
  return (
    mailer && { db: env.DB, mailer, clock, timeZone: env.REPORT_TIME_ZONE || 'UTC', dashboard: env.DASHBOARD_URL }
  );
}

/** At most one email a week while the backups fail. */
export async function sendBackupAlert(env: Env, clock: () => Date, lastDay: string | null): Promise<void> {
  const job = createJob(env, clock);
  if (job) {
    await logFailure('backup email', () =>
      sendOnce(job, { site: '', kind: 'backup', pauseMs: BACKUP_ALERT_PAUSE_MS }, async () => backupEmail(lastDay)),
    );
  }
}

export async function sendDueEmails(env: Env, clock: () => Date = () => new Date()): Promise<void> {
  const job = createJob(env, clock);
  if (!job) {
    return;
  }

  await logFailure('weekly email', () => sendWeekly(job));
  await logFailure('spike emails', () => sendSpikes(job));
}
