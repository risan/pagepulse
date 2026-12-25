import { describe, expect, it } from 'vitest';
import { BREAKDOWN_CACHE_VERSION, breakdownCacheKey } from '../src/cache';
import type { BreakdownFilters } from '../src/types';

const ORIGIN = 'https://stats.example.com';

describe('breakdown cache key', () => {
  it('is under the Access gate, with a version', () => {
    const { pathname } = new URL(breakdownCacheKey(ORIGIN, 'example.com', '7d', null).url);
    expect(pathname).toBe(`/dashboard/api/breakdown/cache/${BREAKDOWN_CACHE_VERSION}`);
  });

  it('is different for each filter and for a stepped report', () => {
    const filters: BreakdownFilters[] = [
      {},
      { utm_source: 'one' },
      { utm_medium: 'one' },
      { utm_campaign: 'one' },
      { channel: 'social' },
      { referrer: 'one' },
      { device: 'one' },
      { browser: 'one' },
      { os: 'one' },
      { country: 'ID' },
      { city: 'ID:Jakarta' },
      { excludePage: 'one' },
      { excludeChannel: 'social' },
      { excludeReferrer: 'one' },
      { excludeDevice: 'one' },
      { excludeBrowser: 'one' },
      { excludeOs: 'one' },
      { excludeCountry: 'ID' },
      { excludeCity: 'ID:Jakarta' },
      { channel: 'social', referrer: 'one' },
    ];
    const keys = filters.map((filter) => breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, filter).url);
    keys.push(breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, {}, undefined, 1).url);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('is the same for the same filters in another order, and for empty ones', () => {
    const key = (filters: BreakdownFilters) => breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, filters).url;
    expect(key({ device: 'mobile', os: 'iOS', city: null })).toBe(key({ os: 'iOS', device: 'mobile' }));
  });
});

it('isolates custom report ranges', () => {
  const key = (from: string, to: string) => breakdownCacheKey(ORIGIN, 'example.com', 'custom', null, 0, {}, {from, to}).url;
  expect(key('2025-01-01','2025-01-02')).not.toBe(key('2025-01-02','2025-01-02'));
  expect(key('2025-01-01','2025-01-02')).not.toBe(key('2025-01-01','2025-01-03'));
});
