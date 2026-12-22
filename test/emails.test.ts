import { beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:test';
import worker from '../src/index';
import { dueWeek } from '../src/email-dates';
import { median, sendDueEmails } from '../src/emails';
import type { Env } from '../src/types';
import { resetDb } from './helpers';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
// Monday, 09:00 in Jakarta (UTC+7).
const MONDAY = new Date('2026-12-21T02:00:00Z');

interface Sent {
  to: string;
  from: { email: string; name: string };
  subject: string;
  text: string;
  html: string;
}

/** The app with a fake mail binding, so no test can reach a real mail service. */
function mailEnv(send: (message: Sent) => Promise<unknown> = async () => ({ messageId: '1' }), overrides = {}) {
  const sent: Sent[] = [];
  const fake: Env = {
    ...env,
    DB: env.DB,
    EMAIL: {
      send: async (message: Sent) => {
        const result = await send(message);
        sent.push(message);
        return result;
      },
    } as unknown as SendEmail,
    REPORT_EMAIL: 'owner@example.com',
    REPORT_FROM: 'pagepulse@example.com',
    REPORT_TIME_ZONE: 'Asia/Jakarta',
    DASHBOARD_URL: 'https://stats.example.com/',
    ...overrides,
  };
  return { fake, sent };
}

interface Row {
  at: string | Date;
  site?: string;
  type?: string;
  slug?: string;
  hash?: string | null;
  referrer?: string;
  group?: string;
  value?: number;
}

async function insert(rows: Row[]) {
  const statements = rows.map((row) =>
    env.DB.prepare(
      `INSERT INTO events (site, type, slug, path, visitor_hash, referrer, source_group, value, created_at)
      VALUES (?1, ?2, ?3, '/' || ?3 || '/', ?4, ?5, ?6, ?7, ?8)`
    ).bind(
      row.site ?? 'example.com',
      row.type ?? 'view',
      row.slug ?? 'post',
      row.hash === undefined ? 'a' : row.hash,
      row.referrer ?? 'direct',
      row.group ?? 'direct',
      row.value ?? 1,
      (row.at instanceof Date ? row.at.toISOString() : row.at).slice(0, 19).replace('T', ' ')
    )
  );
  for (let start = 0; start < statements.length; start += 100) {
    await env.DB.batch(statements.slice(start, start + 100));
  }
}

const many = (count: number, row: Row): Row[] => Array.from({ length: count }, () => row);
const notifications = async () => (await env.DB.prepare('SELECT * FROM notifications ORDER BY kind, site').all()).results;

beforeEach(async () => {
  await resetDb();
  await env.DB.prepare(
    `INSERT INTO sites (id, name, domain, removed_at) VALUES
    ('example.com', 'My <blog>', 'example.com', NULL), ('quiet.com', 'Quiet', 'quiet.com', NULL),
    ('gone.com', 'Gone', 'gone.com', '2026-01-01')`
  ).run();
});

describe('the week that is due', () => {
  it('changes on Monday at 08:00 in the time zone of the owner', () => {
    const week = (now: string, zone = 'Asia/Jakarta') => dueWeek(new Date(now), zone).first;
    expect(week('2026-12-21T00:59:59Z')).toBe('2026-12-07');
    expect(week('2026-12-21T01:00:00Z')).toBe('2026-12-14');
    expect(week('2026-12-27T23:00:00Z')).toBe('2026-12-14');
    expect(week('2026-12-21T01:00:00Z', 'America/New_York')).toBe('2026-12-07');
    expect(week('2026-12-21T13:00:00Z', 'America/New_York')).toBe('2026-12-14');
  });

  it('starts and ends at local midnight, also when the clock changes in that week', () => {
    // Berlin left summer time on Sunday, October 25, 2026.
    expect(dueWeek(new Date('2026-10-26T12:00:00Z'), 'Europe/Berlin')).toEqual({
      first: '2026-10-19',
      last: '2026-10-25',
      previousFrom: new Date('2026-10-11T22:00:00Z'),
      from: new Date('2026-10-18T22:00:00Z'),
      to: new Date('2026-10-25T23:00:00Z'),
    });
  });
});

describe('weekly email', () => {
  it('summarises Monday to Sunday for every site, compared with the week before', async () => {
    await insert([
      { at: '2026-12-13T16:59:59Z', hash: 'p', slug: 'old' }, // Sunday 23:59:59 in Jakarta: the week before
      { at: '2026-12-08T10:00:00Z', hash: 'q', slug: 'old' },
      { at: '2026-12-13T17:00:00Z', hash: 'a', referrer: 't.co', group: 'social' }, // Monday 00:00:00
      { at: '2026-12-15T10:00:00Z', hash: 'a', referrer: 'x.com', group: 'social' },
      { at: '2026-12-16T10:00:00Z', hash: 'b', slug: 'index', referrer: 'internal', group: 'internal' },
      { at: '2026-12-16T10:00:00Z', type: 'like', value: 4 },
      { at: '2026-12-16T10:00:00Z', type: 'missing', slug: 'missing' },
      { at: '2026-12-20T17:00:00Z', hash: 'late' }, // the next Monday
      { at: '2026-12-16T10:00:00Z', site: 'gone.com' },
    ]);
    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, MONDAY);

    expect(sent).toHaveLength(1);
    const [email] = sent;
    expect(email).toMatchObject({
      to: 'owner@example.com',
      from: { email: 'pagepulse@example.com' },
      subject: 'Weekly report: 3 views, Dec 14 – Dec 20',
    });
    expect(email.text).toContain('3 page views (+50%)\n2 visitors (0%)\n4 likes (0 the week before)');
    expect(email.text).toContain('Top pages:\n- /post/: 2\n- /index/: 1');
    expect(email.text).toContain('Top sources:\n- X: 2');
    expect(email.text).toContain(
      'https://stats.example.com/dashboard?site=example.com&period=custom&from=2026-12-14&to=2026-12-20'
    );
    expect(email.text).toContain('Quiet\nNo page views.');
    expect(email.text).not.toContain('Gone');
    expect(email.html).toContain('My &lt;blog&gt;');
    expect(email.html).not.toContain('<blog>');
  });

  it('does not compare visitors with a week that has views without a visitor id', async () => {
    await insert([{ at: '2026-12-08T10:00:00Z', hash: null }, { at: '2026-12-15T10:00:00Z' }]);
    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, MONDAY);
    expect(sent[0].text).toContain('1 page view (0%)\n1 visitor\n0 likes');
  });

  it('sends once when runs repeat or overlap, and again the next week', async () => {
    let release = () => {};
    const slow = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { fake, sent } = mailEnv(() => slow);
    const runs = [sendDueEmails(fake, MONDAY), sendDueEmails(fake, MONDAY), sendDueEmails(fake, MONDAY)];
    await vi.waitFor(async () => expect(await notifications()).toHaveLength(1));
    release();
    await Promise.all(runs);
    await sendDueEmails(fake, new Date(MONDAY.getTime() + HOUR));
    await sendDueEmails(fake, new Date(MONDAY.getTime() + 6 * DAY));
    expect(sent).toHaveLength(1);
    expect(await notifications()).toMatchObject([
      { site: '', kind: 'weekly', claim: null, sent_period: '2026-12-14', sent_at: '2026-12-21 02:00:00' },
    ]);

    await sendDueEmails(fake, new Date(MONDAY.getTime() + 7 * DAY));
    expect(sent).toHaveLength(2);
  });

  it('tries again after a failure, and logs no address', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    let failures = 2;
    const { fake, sent } = mailEnv(async () => {
      if (failures > 0) {
        failures -= 1;
        throw Object.assign(new Error('owner@example.com is not verified'), { code: 'E_RECIPIENT_PLAN_RESTRICTED' });
      }
    });
    for (const hours of [0, 1, 2, 3]) {
      await sendDueEmails(fake, new Date(MONDAY.getTime() + hours * HOUR));
    }

    expect(sent).toHaveLength(1);
    expect(log.mock.calls).toEqual(Array(2).fill(['Could not send the weekly email: E_RECIPIENT_PLAN_RESTRICTED']));
    log.mockRestore();
  });

  it('takes over from a run that stopped, after 30 minutes', async () => {
    await env.DB.prepare(
      "INSERT INTO notifications (site, kind, claim, claimed_at) VALUES ('', 'weekly', 'lost', '2026-12-21 02:00:00')"
    ).run();
    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, new Date(MONDAY.getTime() + 29 * 60 * 1000));
    expect(sent).toHaveLength(0);
    await sendDueEmails(fake, new Date(MONDAY.getTime() + 30 * 60 * 1000));
    expect(sent).toHaveLength(1);
  });
});

describe('spike email', () => {
  // Wednesday, when the weekly email was already sent.
  const NOW = new Date('2026-12-23T05:00:00Z');
  const ago = (ms: number) => new Date(NOW.getTime() - ms);
  const steady = (perDay: number, days = 28): Row[] =>
    Array.from({ length: days }, (_, day) => many(perDay, { at: ago((day + 1.5) * DAY) })).flat();

  beforeEach(async () => {
    await env.DB.prepare(
      "INSERT INTO notifications (site, kind, sent_period, sent_at) VALUES ('', 'weekly', '2026-12-14', '2026-12-21 02:00:00')"
    ).run();
  });

  it('is sent from 50 views and three times the usual day', async () => {
    await insert([...steady(20), ...many(59, { at: ago(HOUR), referrer: 'news.ycombinator.com', group: 'social' })]);
    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, NOW);
    expect(sent).toHaveLength(0);

    await insert([{ at: ago(23.9 * HOUR), slug: 'other' }]);
    await sendDueEmails(fake, NOW);
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe('example.com: 60 views in 24 hours');
    expect(sent[0].text).toContain('60 page views in the last 24 hours. A usual day has 20.');
    expect(sent[0].text).toContain('- /post/: 59\n- /other/: 1');
    expect(sent[0].text).toContain('- Hacker News: 59');
  });

  it('counts days without views as 0, but needs 50 views and a site of 14 days', async () => {
    await insert([{ at: ago(13.9 * DAY) }, ...many(60, { at: ago(HOUR) })]);
    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, NOW);
    expect(sent).toHaveLength(0);

    await insert([{ at: ago(14 * DAY) }, { at: ago(20 * DAY), site: 'quiet.com' }]);
    await insert(many(49, { at: ago(HOUR), site: 'quiet.com' }));
    await insert([{ at: ago(20 * DAY), site: 'gone.com' }, ...many(90, { at: ago(HOUR), site: 'gone.com' })]);
    await sendDueEmails(fake, NOW);
    expect(sent.map(({ subject }) => subject)).toEqual(['example.com: 60 views in 24 hours']);
  });

  it('pauses for 48 hours after a sent email, for that site only', async () => {
    const week = Array.from({ length: 5 }, (_, day) => many(60, { at: new Date(NOW.getTime() + (day - 0.5) * DAY) }));
    await insert([{ at: ago(40 * DAY) }, ...week.flat()]);
    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, NOW);
    await sendDueEmails(fake, NOW);
    await sendDueEmails(fake, new Date(NOW.getTime() + 47 * HOUR));
    expect(sent).toHaveLength(1);

    await insert([{ at: ago(40 * DAY), site: 'quiet.com' }]);
    await insert(many(50, { at: new Date(NOW.getTime() + 46 * HOUR), site: 'quiet.com' }));
    await sendDueEmails(fake, new Date(NOW.getTime() + 47 * HOUR));
    expect(sent).toHaveLength(2);
    await sendDueEmails(fake, new Date(NOW.getTime() + 48 * HOUR));
    expect(sent.map(({ subject }) => subject.split(':')[0])).toEqual(['example.com', 'quiet.com', 'example.com']);
  });

  it('tries again after a failure while the spike lasts, and one failure does not stop other sites', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const site of ['example.com', 'quiet.com']) {
      await insert([{ at: ago(40 * DAY), site }, ...many(site === 'example.com' ? 70 : 60, { at: ago(HOUR), site })]);
    }

    let failing = true;
    const { fake, sent } = mailEnv(async ({ subject }) => {
      if (failing && subject.startsWith('example.com')) {
        throw new Error('down');
      }
    });
    await sendDueEmails(fake, NOW);
    expect(sent.map(({ subject }) => subject)).toEqual(['quiet.com: 60 views in 24 hours']);
    failing = false;
    await sendDueEmails(fake, new Date(NOW.getTime() + HOUR));
    expect(sent).toHaveLength(2);
    log.mockRestore();
  });

  it('uses the median, so one busy day does not hide the next', () => {
    expect(median([5, 1, 100])).toBe(5);
    expect(median([1, 2, 3, 100])).toBe(2.5);
    expect(median(Array(28).fill(0))).toBe(0);
  });
});

describe('without a complete setup', () => {
  it('sends nothing and touches nothing', async () => {
    for (const missing of ['EMAIL', 'REPORT_EMAIL', 'REPORT_FROM']) {
      const { fake, sent } = mailEnv(undefined, { [missing]: undefined });
      await sendDueEmails(fake, MONDAY);
      expect(sent, missing).toEqual([]);
    }

    expect(await notifications()).toEqual([]);
  });

  it('runs from the hourly trigger, and the test setup itself has no recipient', async () => {
    expect(env.REPORT_EMAIL).toBeUndefined();
    const { fake, sent } = mailEnv();
    await worker.scheduled({} as ScheduledController, fake);
    expect(sent.map(({ subject }) => subject.split(':')[0])).toEqual(['Weekly report']);
  });
});
