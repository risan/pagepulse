import { describe, expect, it } from 'vitest';
import { BREAKDOWN_CACHE_VERSION, breakdownCacheKey } from '../src/cache';

const ORIGIN = 'https://stats.example.com';

describe('breakdown cache key', () => {
  it('uses v7 and includes source, device, browser, and OS filters', () => {
    const key = breakdownCacheKey(ORIGIN, 'example.com', 'all', 'post', 420, {
      channel: 'social',
      referrer: 'Hacker News',
      device: 'mobile',
      browser: 'Safari',
      os: 'iOS',
    });
    const url = new URL(key.url);

    expect(BREAKDOWN_CACHE_VERSION).toBe('v7');
    expect(url.pathname).toBe('/dashboard/api/breakdown/cache/v7');
    expect(url.searchParams.get('channel')).toBe('social');
    expect(url.searchParams.get('referrer')).toBe('Hacker News');
    expect(url.searchParams.get('device')).toBe('mobile');
    expect(url.searchParams.get('browser')).toBe('Safari');
    expect(url.searchParams.get('os')).toBe('iOS');
  });

  it('separates every filter combination, including an unfiltered breakdown', () => {
    const base = breakdownCacheKey(ORIGIN, 'example.com', '7d', null);
    const channel = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { channel: 'social' });
    const referrer = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { referrer: 'Hacker News' });
    const device = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { device: 'mobile' });
    const browser = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { browser: 'Safari' });
    const os = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { os: 'iOS' });
    const combination = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, {
      channel: 'social',
      referrer: 'Hacker News',
      device: 'mobile',
      browser: 'Safari',
      os: 'iOS',
    });

    expect(new Set([base.url, channel.url, referrer.url, device.url, browser.url, os.url, combination.url]).size).toBe(
      7,
    );
  });
});
