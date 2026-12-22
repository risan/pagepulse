import { describe, expect, it } from 'vitest';
import { bucketBounds, parsePeriod, parseTzOffset, periodWindow } from '../src/utils';

describe('parsePeriod', () => {
  it('accepts the all-time period', () => {
    expect(parsePeriod('all')).toBe('all');
  });
});

describe('parseTzOffset', () => {
  it('treats a missing value as UTC', () => {
    expect(parseTzOffset(null)).toBe(0);
    expect(parseTzOffset('')).toBe(0);
  });

  it('accepts integers from -720 to 840', () => {
    expect(parseTzOffset('420')).toBe(420);
    expect(parseTzOffset('-180')).toBe(-180);
    expect(parseTzOffset('-720')).toBe(-720);
    expect(parseTzOffset('840')).toBe(840);
    expect(parseTzOffset('0')).toBe(0);
  });

  it('rejects anything else', () => {
    for (const raw of ['841', '-721', '1.5', 'abc', '4 20', '+420', '1e2', '0x10']) {
      expect(parseTzOffset(raw), raw).toBeNull();
    }
  });
});

describe('periodWindow with a time zone', () => {
  const now = new Date('2026-12-20T22:00:00Z');

  it('is unchanged without an offset', () => {
    const window = periodWindow('7d', now);

    expect(window.end.toISOString()).toBe('2026-12-21T00:00:00.000Z');
    expect(window.buckets[6]).toBe('2026-12-20');
  });

  it('ends the 7d window at local midnight tomorrow and labels local days', () => {
    const window = periodWindow('7d', now, 420);

    expect(window.end.toISOString()).toBe('2026-12-21T17:00:00.000Z');
    expect(window.from.toISOString()).toBe('2026-12-14T17:00:00.000Z');
    expect(window.previousFrom.toISOString()).toBe('2026-12-07T17:00:00.000Z');
    expect(window.buckets).toEqual([
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
      '2026-12-21',
    ]);
    expect(window.previousBuckets).toEqual([
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
      '2026-12-14',
    ]);
  });

  it('handles a negative offset', () => {
    const window = periodWindow('7d', now, -180);

    expect(window.end.toISOString()).toBe('2026-12-21T03:00:00.000Z');
    expect(window.buckets[6]).toBe('2026-12-20');
  });

  it('labels local hours, also for a half-hour offset', () => {
    const window = periodWindow('24h', now, 330);

    expect(window.buckets).toHaveLength(24);
    expect(window.previousBuckets).toHaveLength(24);
    expect(window.buckets[23]).toBe('2026-12-21 03:00');
    expect(window.end.toISOString()).toBe('2026-12-20T22:30:00.000Z');
    expect(window.previousBuckets[23]).toBe('2026-12-20 03:00');
  });

  it('labels local months', () => {
    const window = periodWindow('12mo', new Date('2026-12-31T20:00:00Z'), 420);

    expect(window.buckets).toHaveLength(12);
    expect(window.buckets[11]).toBe('2027-01');
    expect(window.previousBuckets).toHaveLength(12);
    expect(window.previousBuckets[11]).toBe('2026-01');
  });

  it('uses the epoch through the exact current time for all-time monthly data', () => {
    const current = new Date('2026-12-20T22:00:00Z');
    const window = periodWindow('all', current, 420);

    expect(window.granularity).toBe('month');
    expect(window.from.toISOString()).toBe('1970-01-01T00:00:00.000Z');
    expect(window.end.toISOString()).toBe(current.toISOString());
    expect(window.previousFrom.toISOString()).toBe(window.from.toISOString());
    expect(window.buckets[window.buckets.length - 1]).toBe('2026-12');
    expect(window.previousBuckets).toEqual([]);
  });

  it('includes the current month when now is exactly its first local midnight', () => {
    const window = periodWindow('all', new Date('2027-01-01T00:00:00Z'));

    expect(window.buckets[window.buckets.length - 1]).toBe('2027-01');
    expect(window.previousBuckets).toEqual([]);
  });
});

describe('fair comparisons', () => {
  it('uses the same elapsed local time for ongoing reports and full time for stepped reports', () => {
    const now = new Date('2024-02-29T10:28:33Z');
    expect(periodWindow('12mo',now,330).previousEnd.toISOString()).toBe('2023-02-28T18:30:00.000Z');
    expect(periodWindow('7d',now,330).previousEnd.toISOString()).toBe('2024-02-22T10:28:33.000Z');
    expect(periodWindow('24h',now,-180).previousEnd.toISOString()).toBe('2024-02-28T10:28:33.000Z');
    for (const period of ['7d','90d','12mo','24h'] as const) {
      const shifted = periodWindow(period,now,-360,undefined,1);
      expect(shifted.previousEnd).toEqual(shifted.from);
      expect(shifted.end).toEqual(periodWindow(period,now,-360).from);
    }
  });
});

describe('custom date windows', () => {
  const now = new Date('2026-03-02T19:37:00Z');
  it('includes both endpoints and compares the same number of local dates across leap day', () => {
    const window = periodWindow('custom', now, 330, {from:'2024-02-29',to:'2024-03-01'});
    expect(window.from.toISOString()).toBe('2024-02-28T18:30:00.000Z');
    expect(window.end.toISOString()).toBe('2024-03-01T18:30:00.000Z');
    expect(window.buckets).toEqual(['2024-02-29','2024-03-01']);
    expect(window.previousBuckets).toEqual(['2024-02-27','2024-02-28']);
  });

  it('shows hourly data for a single local day and stops at the current hour today', () => {
    const past = periodWindow('custom', now, -300, {from:'2026-03-01',to:'2026-03-01'});
    expect(past.granularity).toBe('hour');
    expect(past.buckets).toHaveLength(24);
    expect(past.previousBuckets[0]).toBe('2026-02-28 00:00');
    const today = periodWindow('custom', now, 330, {from:'2026-03-03',to:'2026-03-03'});
    expect(today.buckets).toEqual(['2026-03-03 00:00','2026-03-03 01:00']);
    expect(today.previousBuckets[0]).toBe('2026-03-02 00:00');
  });
});

describe('chart intervals', () => {
  it('converts local calendar months and partial boundaries to UTC', () => {
    const now = new Date('2026-03-12T00:00:00Z');
    const window = periodWindow('all', now, -300);
    expect(bucketBounds(window,'2026-02',-300)).toEqual({
      from: new Date('2026-02-01T05:00:00Z'), end:new Date('2026-03-01T05:00:00Z')
    });
    expect(bucketBounds(window,'2026-03',-300)?.end).toEqual(new Date(now.getTime()+1000));
    expect(bucketBounds(window,'1969-12',-300)?.from).toEqual(new Date(0));
    expect(bucketBounds(window,'2026-04',-300)).toBeNull();
  });
});
