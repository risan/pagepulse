import { EFFECTIVE_SOURCE_GROUP_SQL, rankedSources } from './db';
import { spikeEmail, weeklyEmail, type EmailContent, type SiteWeek, type Spike, type WeekTotals } from './email-content';
import { dueWeek, type ReportWeek } from './email-dates';
import { DAY_MS } from './report-dates';
import type { Env, SourceGroup, TopPage, TopSource } from './types';
import { nextSecond, randomHex, sqlDateTime } from './utils';

const CLAIM_MS = 30 * 60 * 1000;
const SPIKE_PAUSE_MS = 48 * 60 * 60 * 1000;
const SPIKE_MIN_VIEWS = 50;
const SPIKE_FACTOR = 3;
const SPIKE_BASELINE_DAYS = 28;
const SPIKE_MIN_AGE_DAYS = 14;
// A free Worker may run 50 queries at a time, and one spike email needs four. The rest follow an hour later.
const MAX_SPIKES_PER_RUN = 8;
const LIST_LENGTH = 5;
const ACTIVE_SITES = 'SELECT id FROM sites WHERE removed_at IS NULL';

interface Mailer {
  send(content: EmailContent): Promise<void>;
}

interface Notification {
  site: string;
  kind: 'weekly' | 'spike';
  /** Skip when this period or a later one was sent. */
  period?: string;
  /** Skip when an email was sent after this moment. */
  notSince?: Date;
}

/** Null unless the binding, the sender and the recipient are all set, so a new install sends nothing. */
function createMailer(env: Env): Mailer | null {
  const { EMAIL: binding, REPORT_EMAIL: to, REPORT_FROM: from } = env;
  if (!binding || !to || !from) {
    return null;
  }

  return {
    async send(content) {
      await binding.send({ from: { email: from, name: 'Pagepulse' }, to, ...content });
    },
  };
}

/** One statement decides, so of two runs at the same time only one gets the token. */
async function claimNotification(
  db: D1Database,
  { site, kind, period, notSince }: Notification,
  now: Date,
): Promise<string | null> {
  const claimed = await db
    .prepare(
      `INSERT INTO notifications (site, kind, claim, claimed_at) VALUES (?1, ?2, ?3, ?4)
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
      sqlDateTime(now),
      sqlDateTime(new Date(now.getTime() - CLAIM_MS)),
      period ?? null,
      notSince ? sqlDateTime(notSince) : null,
    )
    .first<{ claim: string }>();
  return claimed?.claim ?? null;
}

/** Claims, sends and marks. After a failure the claim is given back, so the next run tries again. */
async function sendOnce(
  db: D1Database,
  notification: Notification,
  now: Date,
  mailer: Mailer,
  compose: () => Promise<EmailContent>,
): Promise<void> {
  const claim = await claimNotification(db, notification, now);
  if (!claim) {
    return;
  }

  const { site, kind, period } = notification;
  try {
    await mailer.send(await compose());
  } catch (error) {
    await db
      .prepare('UPDATE notifications SET claim = NULL, claimed_at = NULL WHERE site = ?1 AND kind = ?2 AND claim = ?3')
      .bind(site, kind, claim)
      .run();
    throw error;
  }

  await db
    .prepare(
      `UPDATE notifications SET claim = NULL, claimed_at = NULL, sent_period = ?4, sent_at = ?5
      WHERE site = ?1 AND kind = ?2 AND claim = ?3`,
    )
    .bind(site, kind, claim, period ?? null, sqlDateTime(now))
    .run();
}

/** The most viewed pages and the sources with the most views, for each of the given sites. */
async function topLists(
  db: D1Database,
  siteIds: string[],
  from: Date,
  to: Date,
): Promise<Map<string, { pages: TopPage[]; sources: TopSource[] }>> {
  const views = `FROM events WHERE site IN (SELECT value FROM json_each(?1))
    AND created_at >= ?2 AND created_at < ?3 AND type = 'view'`;
  const [pages, sources] = await db.batch<{ site: string; views: number }>(
    [
      `SELECT site, slug, path, views FROM (
        SELECT site, slug, MAX(path) AS path, COUNT(*) AS views,
          ROW_NUMBER() OVER (PARTITION BY site ORDER BY COUNT(*) DESC, slug) AS position
        ${views} GROUP BY site, slug
      ) WHERE position <= ${LIST_LENGTH} ORDER BY site, position`,
      // More rows than shown, because hosts such as t.co and x.com become one name.
      `SELECT site, referrer, source_group, views FROM (
        SELECT site, referrer, ${EFFECTIVE_SOURCE_GROUP_SQL} AS source_group, COUNT(*) AS views,
          ROW_NUMBER() OVER (PARTITION BY site ORDER BY COUNT(*) DESC, referrer) AS position
        ${views} AND source_group <> 'internal' GROUP BY 1, 2, 3
      ) WHERE position <= 50`,
    ].map((sql) => db.prepare(sql).bind(JSON.stringify(siteIds), sqlDateTime(from), sqlDateTime(to))),
  );

  return new Map(
    siteIds.map((id) => {
      const own = <T>(result: D1Result<{ site: string }>) => result.results.filter((row) => row.site === id) as T[];
      return [
        id,
        {
          pages: own<TopPage>(pages),
          sources: rankedSources(
            own<{ referrer: string | null; source_group: SourceGroup; views: number }>(sources),
          ).slice(0, LIST_LENGTH),
        },
      ];
    }),
  );
}

const NO_TOTALS: WeekTotals = { views: 0, visitors: 0, likes: 0, hashed_views: 0 };

async function weekReport(
  db: D1Database,
  week: ReportWeek,
  sites: { id: string; name: string; domain: string }[],
): Promise<SiteWeek[]> {
  // Bounded on both sides of the first line, so the previous week is one range with this one.
  const { results } = await db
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
    .bind(sqlDateTime(week.previousFrom), sqlDateTime(week.from), sqlDateTime(week.to))
    .all<WeekTotals & { site: string; is_current: number }>();
  const lists = await topLists(
    db,
    sites.map(({ id }) => id),
    week.from,
    week.to,
  );
  const totals = (id: string, current: number) =>
    results.find((row) => row.site === id && row.is_current === current) ?? NO_TOTALS;
  return sites
    .map((site) => ({
      ...site,
      ...(lists.get(site.id) ?? { pages: [], sources: [] }),
      current: totals(site.id, 1),
      previous: totals(site.id, 0),
    }))
    .sort((a, b) => b.current.views - a.current.views || a.domain.localeCompare(b.domain));
}

async function sendWeekly(env: Env, mailer: Mailer, now: Date): Promise<void> {
  const { results: sites } = await env.DB.prepare(
    'SELECT id, name, domain FROM sites WHERE removed_at IS NULL',
  ).all<{ id: string; name: string; domain: string }>();
  if (sites.length === 0) {
    return;
  }

  const week = dueWeek(now, env.REPORT_TIME_ZONE || 'UTC');
  await sendOnce(env.DB, { site: '', kind: 'weekly', period: week.first }, now, mailer, async () =>
    weeklyEmail(week, await weekReport(env.DB, week, sites), env.DASHBOARD_URL),
  );
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length / 2;
  return sorted.length % 2 === 1 ? sorted[Math.floor(middle)] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Sites whose last 24 hours are far above their usual day, busiest first. */
async function findSpikes(db: D1Database, now: Date): Promise<Omit<Spike, 'pages' | 'sources'>[]> {
  const from = new Date(now.getTime() - DAY_MS);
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
      sqlDateTime(nextSecond(now)),
      sqlDateTime(new Date(now.getTime() - SPIKE_PAUSE_MS)),
      sqlDateTime(new Date(now.getTime() - SPIKE_MIN_AGE_DAYS * DAY_MS)),
    )
    .all<{ id: string; name: string; domain: string; views: number }>();
  if (busy.length === 0) {
    return [];
  }

  const { results: days } = await db
    .prepare(
      `SELECT site, (unixepoch(?3) - unixepoch(created_at) - 1) / 86400 AS day, COUNT(*) AS views FROM events
      WHERE site IN (SELECT value FROM json_each(?1)) AND created_at >= ?2 AND created_at < ?3 AND type = 'view'
      GROUP BY site, day`,
    )
    .bind(
      JSON.stringify(busy.map(({ id }) => id)),
      sqlDateTime(new Date(from.getTime() - SPIKE_BASELINE_DAYS * DAY_MS)),
      sqlDateTime(from),
    )
    .all<{ site: string; views: number }>();

  return busy
    .map(({ id, name, domain, views }) => {
      // Days without views have no row, and count as 0.
      const usualDays = Array<number>(SPIKE_BASELINE_DAYS).fill(0);
      days.filter((day) => day.site === id).forEach((day, index) => {
        usualDays[index] = day.views;
      });
      return { id, name, domain, views, usual: median(usualDays) };
    })
    .filter((site) => site.views >= SPIKE_FACTOR * site.usual)
    .slice(0, MAX_SPIKES_PER_RUN);
}

async function sendSpikes(env: Env, mailer: Mailer, now: Date): Promise<void> {
  const notSince = new Date(now.getTime() - SPIKE_PAUSE_MS);
  for (const spike of await findSpikes(env.DB, now)) {
    await logFailure('spike email', () =>
      sendOnce(env.DB, { site: spike.id, kind: 'spike', notSince }, now, mailer, async () => {
        const lists = await topLists(env.DB, [spike.id], new Date(now.getTime() - DAY_MS), nextSecond(now));
        return spikeEmail({ ...spike, ...lists.get(spike.id)! }, env.DASHBOARD_URL);
      }),
    );
  }
}

/** One failed email must not stop the others. The message can hold the address, so only the code is logged. */
async function logFailure(what: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error) {
    const { code, name } = error as { code?: string; name?: string };
    console.error(`Could not send the ${what}: ${code ?? name ?? 'unknown error'}`);
  }
}

export async function sendDueEmails(env: Env, now: Date = new Date()): Promise<void> {
  const mailer = createMailer(env);
  if (!mailer) {
    return;
  }

  await logFailure('weekly email', () => sendWeekly(env, mailer, now));
  await logFailure('spike emails', () => sendSpikes(env, mailer, now));
}
