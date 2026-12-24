import { beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:test';
import worker from '../src/index';
import { daysBefore, dueWeek } from '../src/email-dates';
import { sendDueEmails as sendAt } from '../src/emails';
import type { Env } from '../src/types';
import { resetDb } from './helpers';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
// Monday, 09:00 in Jakarta (UTC+7).
const MONDAY = new Date('2026-12-21T02:00:00Z');

const sendDueEmails = (fake: Env, now: Date) => sendAt(fake, () => now);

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
      VALUES (?1, ?2, ?3, '/' || ?3 || '/', ?4, ?5, ?6, ?7, ?8)`,
    ).bind(
      row.site ?? 'example.com',
      row.type ?? 'view',
      row.slug ?? 'post',
      row.hash === undefined ? 'a' : row.hash,
      row.referrer ?? 'direct',
      row.group ?? 'direct',
      row.value ?? 1,
      (row.at instanceof Date ? row.at.toISOString() : row.at).slice(0, 19).replace('T', ' '),
    ),
  );
  for (let start = 0; start < statements.length; start += 100) {
    await env.DB.batch(statements.slice(start, start + 100));
  }
}

const many = (count: number, row: Row): Row[] => Array.from({ length: count }, () => row);
const notifications = async () =>
  (await env.DB.prepare('SELECT * FROM notifications ORDER BY kind, site').all()).results;

beforeEach(async () => {
  await resetDb();
  await env.DB.prepare(
    `INSERT INTO sites (id, name, domain, removed_at) VALUES
    ('example.com', 'My <blog>', 'example.com', NULL), ('quiet.com', 'Quiet', 'quiet.com', NULL),
    ('gone.com', 'Gone', 'gone.com', '2026-01-01')`,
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

  it('counts back whole local days, also over a clock change', () => {
    const days = (end: string) =>
      daysBefore(new Date(end), 3, 'Europe/Berlin').map((day) => day.toISOString().slice(5, 16));
    expect(days('2026-10-26T11:00:00Z')).toEqual(['10-25T11:00', '10-24T10:00', '10-23T10:00']);
    expect(days('2026-03-30T10:00:00Z')).toEqual(['03-29T10:00', '03-28T11:00', '03-27T11:00']);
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
      { at: '2026-12-16T10:00:00Z', type: 'click', hash: 'c' },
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
      'https://stats.example.com/dashboard?site=example.com&period=custom&from=2026-12-14&to=2026-12-20',
    );
    expect(email.text).not.toContain('Internal');
    expect(email.text).toContain('Quiet\nNo page views or likes, as in the week before.');
    expect(email.text).toContain('Dec 14 – Dec 20 (Asia/Jakarta time)');
    expect(email.text).not.toContain('Gone');
    expect(email.html).toContain('My &lt;blog&gt;');
    expect(email.html).not.toContain('<blog>');
  });

  it('draws the views of each local day and links the pages', async () => {
    await insert([
      ...many(2, { at: '2026-12-13T17:00:00Z' }), // Monday 00:00:00 in Jakarta
      { at: '2026-12-14T16:59:59Z', slug: 'about' }, // Monday 23:59:59
      { at: '2026-12-14T17:00:00Z' }, // Tuesday
      ...many(4, { at: '2026-12-20T16:59:59Z' }), // Sunday 23:59:59
    ]);
    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, MONDAY);
    const [{ text, html }] = sent;
    expect(text).toContain('Page views per day: Mon 3, Tue 1, Wed 0, Thu 0, Fri 0, Sat 0, Sun 4');
    expect([...html.matchAll(/title="(\w+: \d+)"/g)].map(([, bar]) => bar)).toEqual([
      'Mon: 3',
      'Tue: 1',
      'Wed: 0',
      'Thu: 0',
      'Fri: 0',
      'Sat: 0',
      'Sun: 4',
    ]);
    expect(html).toContain('<a href="https://example.com/post/"');
    expect(html).toContain(
      'No views or likes, as in the week before:</b> <a href="https://stats.example.com/dashboard?site=quiet.com',
    );
  });

  it('counts the days of a week in which the clock changes', async () => {
    await insert([
      { at: '2026-10-24T21:59:59Z' }, // Saturday 23:59:59 in Berlin, still summer time
      ...many(2, { at: '2026-10-24T22:00:00Z' }), // Sunday 00:00:00
      ...many(3, { at: '2026-10-25T22:59:59Z' }), // Sunday 23:59:59, now winter time
    ]);
    const { fake, sent } = mailEnv(undefined, { REPORT_TIME_ZONE: 'Europe/Berlin' });
    await sendDueEmails(fake, new Date('2026-10-26T09:00:00Z'));
    expect(sent[0].text).toContain('Fri 0, Sat 1, Sun 5');
  });

  it('keeps addresses from visitors inside the link', async () => {
    await env.DB.prepare(
      `INSERT INTO events (site, type, slug, path, referrer, source_group, created_at)
      VALUES ('example.com', 'view', 'x', '/"><script>', 'direct', 'direct', '2026-12-15 10:00:00')`,
    ).run();
    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, MONDAY);
    expect(sent[0].html).toContain('<a href="https://example.com/&quot;&gt;&lt;script&gt;"');
    expect(sent[0].html).not.toContain('<script');
  });

  it('links only addresses on the site itself', async () => {
    const add = (path: string) =>
      env.DB.prepare(
        `INSERT INTO events (site, type, slug, path, referrer, source_group, created_at)
        VALUES ('example.com', 'view', ?1, ?1, 'direct', 'direct', '2026-12-15 10:00:00')`,
      ).bind(path);
    await env.DB.batch(['@other.example/page', '.other.example/', '//other.example/', '/fine/'].map(add));
    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, MONDAY);
    const links = [...sent[0].html.matchAll(/href="([^"]+)"/g)].map(([, href]) => new URL(href).hostname);
    expect(new Set(links)).toEqual(new Set(['example.com', 'stats.example.com']));
    expect(sent[0].html).toContain('@other&zwnj;.&zwnj;example/page');
  });

  it('shows every site in full while they fit', async () => {
    const at = '2026-12-15T10:00:00Z';
    for (let i = 0; i < 10; i += 1) {
      const site = `s${i}.com`;
      await env.DB.prepare('INSERT INTO sites (id, name, domain) VALUES (?1, ?1, ?1)').bind(site).run();
      await insert(
        ['a', 'b', 'c', 'd', 'e'].map((slug) => ({
          at,
          site,
          slug: `blog/2026/12/guide-to-building-a-web-app-part-${slug}`,
          referrer: `${slug}.com`,
          group: 'other',
        })),
      );
    }

    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, MONDAY);
    expect(sent[0].html.match(/Page views per day/g)).toHaveLength(10);
    expect(sent[0].html).not.toContain('More sites');
  });

  it('keeps the end of long names, which tells them apart', async () => {
    const at = '2026-12-15T10:00:00Z';
    await insert([
      { at, slug: 'a'.repeat(120) + '/first' },
      { at, slug: 'a'.repeat(120) + '/second' },
    ]);
    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, MONDAY);
    expect(sent[0].text).toMatch(/- \/a+…a+\/first\/: 1\n- \/a+…a+\/second\/: 1/);
  });

  it('stays small enough for Gmail with many sites and long names', async () => {
    const at = '2026-12-15T10:00:00Z';
    for (let i = 0; i < 40; i += 1) {
      const site = `s${i}.com`;
      await env.DB.prepare('INSERT INTO sites (id, name, domain) VALUES (?1, ?1, ?1)').bind(site).run();
      await insert(
        ['a', 'b', 'c', 'd', 'e'].map((slug) => ({
          at,
          site,
          slug: slug + 'é'.repeat(200),
          referrer: '.'.repeat(3000) + slug,
          group: 'other',
        })),
      );
    }

    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, MONDAY);
    expect(new TextEncoder().encode(sent[0].html).length).toBeLessThan(100_000);
    for (let i = 0; i < 40; i += 1) {
      expect(sent[0].html).toContain(`site=s${i}.com&amp;`);
    }

    expect(sent[0].html).toContain('</a>: 5 page views (0 the week before), 1 visitor');
  });

  it.each([
    // The clock jumps from midnight to 01:00 on Sunday, so 03:30 UTC is still Saturday.
    ['America/Santiago', '2026-09-07T14:00:00Z', '2026-09-06T03:30:00Z', '2026-09-06T04:00:00Z'],
    ['America/Havana', '2026-03-09T14:00:00Z', '2026-03-08T04:30:00Z', '2026-03-08T05:00:00Z'],
  ])('finds the start of a day without a midnight in %s', async (zone, now, saturday, sunday) => {
    await insert([{ at: saturday }, ...many(2, { at: sunday })]);
    const { fake, sent } = mailEnv(undefined, { REPORT_TIME_ZONE: zone });
    await sendDueEmails(fake, new Date(now));
    expect(sent[0].text).toContain('Sat 1, Sun 2');
  });

  it('says what it knows about visitors when views have no visitor id', async () => {
    const lines = async (before: (string | null)[], now: (string | null)[]) => {
      await env.DB.batch([env.DB.prepare('DELETE FROM events'), env.DB.prepare('DELETE FROM notifications')]);
      await insert([
        ...before.map((hash) => ({ at: '2026-12-08T10:00:00Z', hash })),
        ...now.map((hash) => ({ at: '2026-12-15T10:00:00Z', hash })),
      ]);
      const { fake, sent } = mailEnv();
      await sendDueEmails(fake, MONDAY);
      return sent[0].text.split('\n')[2];
    };
    expect(await lines(['a'], ['a', 'b'])).toBe('2 visitors (+100%)');
    expect(await lines([null], ['a'])).toBe('1 visitor');
    expect(await lines(['a'], ['a', null])).toBe('At least 1 visitor');
    expect(await lines(['a'], [null])).toBe('Visitors: not known');
  });

  it('adds the domain to sites with the same name', async () => {
    await env.DB.prepare("UPDATE sites SET name = 'Blog'").run();
    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, MONDAY);
    expect(sent[0].text).toMatch(/^Blog \(example\.com\)\n[^]*\nBlog \(quiet\.com\)\n/);
  });

  it('shows how a site went quiet', async () => {
    await insert([
      { at: '2026-12-08T10:00:00Z' },
      { at: '2026-12-08T10:00:00Z', type: 'like', value: 5 },
      { at: '2026-12-08T10:00:00Z', type: 'like', value: 5, site: 'quiet.com' },
    ]);
    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, MONDAY);
    expect(sent[0].text).toContain('0 page views (-100%)\n0 visitors (-100%)\n0 likes (-100%)');
    expect(sent[0].text).toContain('Quiet\n0 page views\n0 visitors\n0 likes (-100%)');
  });

  it('keeps names from visitors on one line, tells same names apart and joins the hosts of one website', async () => {
    const at = '2026-12-15T10:00:00Z';
    await insert([
      ...many(4, { at, referrer: 'news\nTotal: 9999', group: 'campaign' }),
      ...many(5, { at, referrer: 'reddit.com', group: 'campaign' }),
      ...many(6, { at, referrer: 'reddit.com', group: 'social' }),
      ...Array.from({ length: 60 }, (_, i) => many(3, { at, referrer: `site${i}.com`, group: 'other' })).flat(),
      ...['t.co', 'twitter.com', 'x.com'].flatMap((referrer) => many(2, { at, referrer, group: 'social' })),
    ]);
    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, MONDAY);
    expect(sent[0].text).toContain(
      'Top sources:\n- Reddit (Social): 6\n- X: 6\n- Reddit (Campaigns): 5\n- news Total: 9999: 4\n- site0.com: 3\n',
    );
    expect(sent[0].html).not.toContain('news\n');
  });

  it('joins the hosts of one website before it cuts a long list, for each site alone', async () => {
    const at = '2026-12-15T10:00:00Z';
    await env.DB.prepare("INSERT INTO sites (id, name, domain) VALUES ('b.com', 'B', 'b.com')").run();
    await insert([
      ...Array.from({ length: 501 }, (_, i) => many(2, { at, referrer: `site${i}.com`, group: 'other' })).flat(),
      ...['t.co', 'twitter.com', 'x.com'].map((referrer) => ({ at, referrer, group: 'social' })),
      ...many(4, { at, site: 'b.com', referrer: 'x.com', group: 'social' }),
    ]);
    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, MONDAY);
    expect(sent[0].text).toContain('Top sources:\n- X: 3\n- site0.com: 2\n');
    expect(sent[0].text).toContain('Top sources:\n- X: 4\n');
  });

  it('sends nothing while there is no site, and leaves the week open', async () => {
    await env.DB.prepare("UPDATE sites SET removed_at = '2026-01-01'").run();
    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, MONDAY);
    expect(sent).toEqual([]);
    await env.DB.prepare('UPDATE sites SET removed_at = NULL').run();
    await sendDueEmails(fake, MONDAY);
    expect(sent).toHaveLength(1);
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
      { site: '', kind: 'weekly', claim: null, sent_period: '2026-12-14', sent_at: '2026-12-21T02:00:00.000Z' },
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
    expect(log.mock.calls).toEqual(
      Array(2).fill(['Problem with the weekly email: the mail service answered E_RECIPIENT_PLAN_RESTRICTED']),
    );
    log.mockRestore();
  });

  it('replaces a week that could not be sent with the next one', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    let failing = true;
    const { fake, sent } = mailEnv(async () => {
      if (failing) {
        throw new Error('down');
      }
    });
    await sendDueEmails(fake, MONDAY);
    failing = false;
    await sendDueEmails(fake, new Date(MONDAY.getTime() + 7 * DAY));
    await sendDueEmails(fake, new Date(MONDAY.getTime() + 7 * DAY + HOUR));
    expect(sent.map(({ subject }) => subject)).toEqual(['Weekly report: 0 views, Dec 21 – Dec 27']);
    log.mockRestore();
  });

  it('tries again to save that an email was sent, and says when that fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    let failures = 2;
    const db = new Proxy(env.DB, {
      get(target, key) {
        if (key !== 'prepare') {
          return Reflect.get(target, key).bind(target);
        }

        return (sql: string) => {
          const statement = target.prepare(sql);
          return sql.includes('sent_at = ?5')
            ? {
                bind: (...values: unknown[]) => ({
                  run: async () => {
                    if (failures > 0) {
                      failures -= 1;
                      throw new Error('D1 is busy');
                    }

                    return statement.bind(...values).run();
                  },
                }),
              }
            : statement;
        };
      },
    });
    const { fake, sent } = mailEnv(undefined, { DB: db });
    await sendDueEmails(fake, MONDAY);
    await sendDueEmails(fake, new Date(MONDAY.getTime() + HOUR));
    expect(sent).toHaveLength(1);
    expect(log).not.toHaveBeenCalled();

    failures = 3;
    await sendDueEmails(fake, new Date(MONDAY.getTime() + 7 * DAY));
    expect(log.mock.calls).toEqual([
      ['Problem with the weekly email: it was sent, but saving that failed, so it can arrive again'],
    ]);
    log.mockRestore();
  });

  it('does not save over a claim that another run took meanwhile', async () => {
    const { fake } = mailEnv(async () => {
      await env.DB.prepare("UPDATE notifications SET claim = 'other'").run();
    });
    await sendDueEmails(fake, MONDAY);
    expect(await notifications()).toMatchObject([{ claim: 'other', sent_at: null, sent_period: null }]);
  });

  it('names a wrong setup in the log', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await sendDueEmails(mailEnv(undefined, { REPORT_TIME_ZONE: 'Mars/Base' }).fake, MONDAY);
    expect(log.mock.calls[0][0]).toContain('Mars/Base');
    await env.DB.prepare('DROP TABLE notifications').run();
    await sendDueEmails(mailEnv().fake, MONDAY);
    expect(log.mock.calls.at(-1)![0]).toContain('no such table: notifications');
    log.mockRestore();
  });

  it('takes over from a run that stopped, after 30 minutes', async () => {
    await env.DB.prepare(
      "INSERT INTO notifications (site, kind, claim, claimed_at) VALUES ('', 'weekly', 'lost', '2026-12-21T02:00:00.000Z')",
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
      "INSERT INTO notifications (site, kind, sent_period, sent_at) VALUES ('', 'weekly', '2026-12-14', '2026-12-21T02:00:00.000Z')",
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
    expect(sent[0].text).toContain('60 page views in 24 hours. A usual day has 20.');
    expect(sent[0].text).toContain('- /post/: 59\n- /other/: 1');
    expect(sent[0].text).toContain('- Hacker News: 59');
  });

  it('draws the views of each hour', async () => {
    await insert([
      ...steady(1),
      ...many(20, { at: ago(DAY) }),
      ...many(30, { at: ago(1.5 * HOUR) }),
      ...many(9, { at: ago(1000) }),
    ]);
    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, NOW);
    const bars = [...sent[0].html.matchAll(/title="([\d:]+): (\d+)"/g)].map(([, name, views]) => [name, Number(views)]);
    expect(sent[0].text).toContain('The busiest hour started at 10:00, with 30 page views.');
    expect(bars).toHaveLength(24);
    expect(bars.filter(([, views]) => views !== 0)).toEqual([
      ['12:00', 20],
      ['10:00', 30],
      ['11:00', 9],
    ]);
  });

  it('counts exactly 24 hours', async () => {
    await insert([{ at: ago(20 * DAY) }, ...many(49, { at: ago(1000) }), { at: ago(DAY + 1000) }, { at: NOW }]);
    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, NOW);
    expect(sent).toHaveLength(0);
    await insert([{ at: ago(DAY) }]);
    await sendDueEmails(fake, NOW);
    expect(sent.map(({ subject }) => subject)).toEqual(['example.com: 50 views in 24 hours']);
  });

  it('counts quiet days, but only since the first view', async () => {
    // 28 known days: 14 with 40 views and 14 without, so the usual day is 20.
    await insert([{ at: ago(40 * DAY) }, ...steady(40, 14), ...many(59, { at: ago(HOUR) })]);
    // 15 days old, and always this busy.
    await insert([...steady(60, 14), ...many(60, { at: ago(HOUR) })].map((row) => ({ ...row, site: 'quiet.com' })));
    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, NOW);
    expect(sent).toHaveLength(0);
    await insert([{ at: ago(HOUR) }]);
    await sendDueEmails(fake, NOW);
    expect(sent.map(({ text }) => text.split('\n')[1])).toEqual(['60 page views in 24 hours. A usual day has 20.']);
  });

  it('counts the day of the first view as a usual day', async () => {
    // First seen in the oldest of the 28 days: 14 busy days, then 14 quiet ones.
    await insert(Array.from({ length: 14 }, (_, day) => many(40, { at: ago((day + 15.5) * DAY) })).flat());
    await insert(many(50, { at: ago(HOUR) }));
    const { fake, sent } = mailEnv();
    await sendDueEmails(fake, NOW);
    expect(sent).toEqual([]);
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

  it('drops a failed spike that is over an hour later', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await insert([{ at: ago(40 * DAY) }, ...many(60, { at: ago(23.5 * HOUR) })]);
    let failing = true;
    const { fake, sent } = mailEnv(async () => {
      if (failing) {
        throw new Error('down');
      }
    });
    await sendDueEmails(fake, NOW);
    expect(log).toHaveBeenCalledTimes(1);
    failing = false;
    await sendDueEmails(fake, new Date(NOW.getTime() + HOUR));
    expect(sent).toEqual([]);
    log.mockRestore();
  });

  it('sends one email for runs at the same time, and starts the pause when it was sent', async () => {
    await insert([{ at: ago(40 * DAY) }, ...many(60, { at: ago(HOUR) }), ...many(60, { at: ago(-46 * HOUR) })]);
    let now = NOW;
    const { fake, sent } = mailEnv(async () => {
      now = new Date(NOW.getTime() + 2 * 60 * 1000 + 900);
    });
    await Promise.all([sendAt(fake, () => now), sendAt(fake, () => now)]);
    expect(sent).toHaveLength(1);
    now = new Date(NOW.getTime() + 48 * HOUR);
    await sendAt(fake, () => now);
    expect(sent).toHaveLength(1);
    now = new Date(NOW.getTime() + 48 * HOUR + 2 * 60 * 1000 + 100);
    await sendAt(fake, () => now);
    expect(sent).toHaveLength(1);
    now = new Date(NOW.getTime() + 48 * HOUR + 2 * 60 * 1000 + 900);
    await sendAt(fake, () => now);
    expect(sent).toHaveLength(2);
  });

  it('sends no email for a site that was removed meanwhile', async () => {
    for (const site of ['example.com', 'quiet.com']) {
      await insert([{ at: ago(40 * DAY), site }, ...many(site === 'example.com' ? 70 : 60, { at: ago(HOUR), site })]);
    }

    const { fake, sent } = mailEnv(async () => {
      await env.DB.prepare("UPDATE sites SET removed_at = '2026-12-23' WHERE id = 'quiet.com'").run();
    });
    await sendDueEmails(fake, NOW);
    expect(sent.map(({ subject }) => subject)).toEqual(['example.com: 70 views in 24 hours']);
  });

  it('stays under the query limit of a free Worker with many busy sites', async () => {
    for (let i = 0; i < 20; i += 1) {
      const site = `s${i}.com`;
      await env.DB.prepare('INSERT INTO sites (id, name, domain) VALUES (?1, ?1, ?1)').bind(site).run();
      await insert([{ at: ago(40 * DAY), site }, ...many(50, { at: ago(HOUR), site })]);
    }

    // Counts every executed statement. The first two attempts to save each sent email fail.
    let queries = 0;
    const saves = new Map<string, number>();
    const counted = (statement: D1PreparedStatement, sql: string, key = ''): D1PreparedStatement =>
      new Proxy(statement, {
        get(target, method) {
          if (method === 'bind') {
            return (...values: unknown[]) => counted(target.bind(...values), sql, String(values[2]));
          }

          const run = Reflect.get(target, method);
          if (!['run', 'all', 'first'].includes(String(method))) {
            return typeof run === 'function' ? run.bind(target) : run;
          }

          return async (...values: unknown[]) => {
            queries += 1;
            const attempt = (saves.get(key) ?? 0) + 1;
            if (sql.includes('sent_at = ?5') && attempt < 3) {
              saves.set(key, attempt);
              throw new Error('D1 is busy');
            }

            return run.apply(target, values);
          };
        },
      });
    const db = {
      prepare: (sql: string) => counted(env.DB.prepare(sql), sql),
      batch: (statements: D1PreparedStatement[]) => {
        queries += statements.length;
        return env.DB.batch(statements);
      },
    };
    const { fake, sent } = mailEnv(undefined, { DB: db });
    await env.DB.prepare('DELETE FROM notifications').run();
    await sendDueEmails(fake, NOW);
    expect(sent).toHaveLength(10);
    expect(queries).toBeGreaterThan(40);
    expect(queries).toBeLessThanOrEqual(50);

    await sendDueEmails(fake, new Date(NOW.getTime() + HOUR));
    await sendDueEmails(fake, new Date(NOW.getTime() + 2 * HOUR));
    expect(sent).toHaveLength(21);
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
    await worker.scheduled({ cron: '0 * * * *' } as ScheduledController, fake);
    expect(sent.map(({ subject }) => subject.split(':')[0])).toEqual(['Weekly report']);
  });
});
