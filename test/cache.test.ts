import { describe, expect, it } from 'vitest';
import { BREAKDOWN_CACHE_VERSION, breakdownCacheKey } from '../src/cache';

const ORIGIN = 'https://stats.example.com';

describe('breakdown cache key', () => {
  it('uses v6 and includes channel and grouped referrer filters', () => {
    const key = breakdownCacheKey(ORIGIN, 'example.com', 'all', 'post', 420, {
      channel: 'social',
      referrer: 'Hacker News',
    });
    const url = new URL(key.url);

    expect(BREAKDOWN_CACHE_VERSION).toBe('v6');
    expect(url.pathname).toBe('/dashboard/api/breakdown/cache/v6');
    expect(url.searchParams.get('channel')).toBe('social');
    expect(url.searchParams.get('referrer')).toBe('Hacker News');
  });

  it('separates filter combinations, including an unfiltered breakdown', () => {
    const base = breakdownCacheKey(ORIGIN, 'example.com', '7d', null);
    const channel = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { channel: 'social' });
    const referrer = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { referrer: 'Hacker News' });
    const combination = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, {
      channel: 'social',
      referrer: 'Hacker News',
    });

    expect(new Set([base.url, channel.url, referrer.url, combination.url]).size).toBe(4);
  });
});
