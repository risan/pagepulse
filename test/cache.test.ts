import { describe, expect, it } from 'vitest';
import { BREAKDOWN_CACHE_VERSION, breakdownCacheKey } from '../src/cache';

const ORIGIN = 'https://stats.example.com';

describe('breakdown cache key', () => {
  it('uses v15 and includes every positive and exclusion filter', () => {
    const key = breakdownCacheKey(ORIGIN, 'example.com', 'all', 'post', 420, {
      channel: 'social',
      referrer: 'Hacker News',
      device: 'mobile',
      browser: 'Safari',
      os: 'iOS',
      country: 'ID',
      city: 'ID:Jakarta',
      excludePage: 'about',
      excludeChannel: 'internal',
      excludeReferrer: 'search:Google',
      excludeDevice: 'tablet',
      excludeBrowser: 'Firefox',
      excludeOs: 'Linux',
      excludeCountry: 'US',
      excludeCity: 'US:Boston',
    });
    const url = new URL(key.url);

    expect(BREAKDOWN_CACHE_VERSION).toBe('v15');
    expect(url.pathname).toBe('/dashboard/api/breakdown/cache/v15');
    expect(url.searchParams.get('channel')).toBe('social');
    expect(url.searchParams.get('referrer')).toBe('Hacker News');
    expect(url.searchParams.get('device')).toBe('mobile');
    expect(url.searchParams.get('browser')).toBe('Safari');
    expect(url.searchParams.get('os')).toBe('iOS');
    expect(url.searchParams.get('country')).toBe('ID');
    expect(url.searchParams.get('city')).toBe('ID:Jakarta');
    expect(url.searchParams.get('excludePage')).toBe('about');
    expect(url.searchParams.get('excludeChannel')).toBe('internal');
    expect(url.searchParams.get('excludeReferrer')).toBe('search:Google');
    expect(url.searchParams.get('excludeDevice')).toBe('tablet');
    expect(url.searchParams.get('excludeBrowser')).toBe('Firefox');
    expect(url.searchParams.get('excludeOs')).toBe('Linux');
    expect(url.searchParams.get('excludeCountry')).toBe('US');
    expect(url.searchParams.get('excludeCity')).toBe('US:Boston');
  });

  it('keeps stepped reports and each UTM field separate', () => {
    const keys = [ {}, {utm_source:'one'}, {utm_medium:'one'}, {utm_campaign:'one'} ].map(
      (filters) => breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, filters).url
    );
    keys.push(breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, {}, undefined, 1).url);
    expect(new Set(keys).size).toBe(5);
  });

  it('separates every filter combination, including an unfiltered breakdown', () => {
    const base = breakdownCacheKey(ORIGIN, 'example.com', '7d', null);
    const channel = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { channel: 'social' });
    const referrer = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { referrer: 'Hacker News' });
    const device = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { device: 'mobile' });
    const browser = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { browser: 'Safari' });
    const os = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { os: 'iOS' });
    const country = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { country: 'ID' });
    const city = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { city: 'ID:Jakarta' });
    const excludePage = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { excludePage: 'about' });
    const excludeChannel = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { excludeChannel: 'internal' });
    const excludeReferrer = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, {
      excludeReferrer: 'search:Google',
    });
    const excludeDevice = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { excludeDevice: 'tablet' });
    const excludeBrowser = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { excludeBrowser: 'Firefox' });
    const excludeOs = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { excludeOs: 'Linux' });
    const excludeCountry = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { excludeCountry: 'US' });
    const excludeCity = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, { excludeCity: 'US:Boston' });
    const combination = breakdownCacheKey(ORIGIN, 'example.com', '7d', null, 0, {
      channel: 'social',
      referrer: 'Hacker News',
      device: 'mobile',
      browser: 'Safari',
      os: 'iOS',
    });

    expect(
      new Set([
        base.url,
        channel.url,
        referrer.url,
        device.url,
        browser.url,
        os.url,
        country.url,
        city.url,
        excludePage.url,
        excludeChannel.url,
        excludeReferrer.url,
        excludeDevice.url,
        excludeBrowser.url,
        excludeOs.url,
        excludeCountry.url,
        excludeCity.url,
        combination.url,
      ]).size,
    ).toBe(17);
  });
});

it('isolates custom report ranges', () => {
  const key = (from: string, to: string) => breakdownCacheKey(ORIGIN, 'example.com', 'custom', null, 0, {}, {from, to}).url;
  expect(key('2025-01-01','2025-01-02')).not.toBe(key('2025-01-02','2025-01-02'));
  expect(key('2025-01-01','2025-01-02')).not.toBe(key('2025-01-01','2025-01-03'));
});
