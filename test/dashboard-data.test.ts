import { describe, expect, it } from 'vitest';
import {
  breakdownRequestKey,
  buildBreakdownUrl,
  canonicalDashboardPath,
  clearBreakdownFilters,
  createRequestSequence,
  elapsedLabel,
  normalizedDashboardRoute,
  patchQuery,
  siteViews,
  stepPeriod,
} from '../web/dashboard-data';

describe('dashboard route data helpers', () => {
  it('keeps report dimensions and steps dates without changing duration or exceeding today', () => {
    const now = new Date('2024-03-01T01:00:00Z');
    const report = { period: 'custom' as const, tz_offset: 0, range: { from: '2024-02-29', to: '2024-03-01' } };
    expect(stepPeriod(report,report.range,-1,now)).toEqual({from:'2024-02-27',to:'2024-02-28',back:null});
    expect(stepPeriod(report,report.range,1,now)).toBeNull();
    const weekly = { ...report, period:'7d' as const };
    expect(stepPeriod(weekly,{},-1,now)).toEqual({back:'1'});
    expect(stepPeriod(weekly,{back:'1'},1,now)).toEqual({back:null});
    expect(stepPeriod(weekly,{},1,now)).toBeNull();
    const query = {period:'7d',back:'2',utm_source:'newsletter',utm_campaign:'alpha',utm_medium:'email'};
    expect(Object.fromEntries(new URLSearchParams(breakdownRequestKey(query)))).toMatchObject(query);
    expect(clearBreakdownFilters(query)).toEqual({period:'7d',back:'2'});
  });

  it('drops stale and duplicate steps without losing dates or filters', () => {
    const path = '/dashboard';
    const query = { period: 'custom', from: '2024-05-22', to: '2024-05-22', utm_medium: 'email' };
    expect(normalizedDashboardRoute(path, { ...query, back: '1' })).toEqual({ path, query });
    for (const back of ['0', '99999', '-1', null, ['1', '2']]) {
      expect(normalizedDashboardRoute(path, { period: '7d', back })).toEqual({ path, query: { period: '7d' } });
    }

    expect(normalizedDashboardRoute(path, { period: 'all', back: '1' })?.query).toEqual({ period: 'all' });
    expect(normalizedDashboardRoute(path, { period: '7d', back: '2' })).toBeNull();
  });

  it('builds a breakdown request with every active report filter and timezone', () => {
    const url = buildBreakdownUrl(
      {
        site: 'site-1',
        period: '30d',
        page: 'posts/intro',
        channel: 'social',
        referrer: 'Hacker News',
        device: 'mobile',
        browser: 'Safari',
        os: 'iOS',
        metric: 'views',
      },
      420,
    );
    const parsed = new URL(url, 'https://stats.example.com');

    expect(parsed.pathname).toBe('/dashboard/api/breakdown');
    expect(Object.fromEntries(parsed.searchParams)).toEqual({
      site: 'site-1',
      period: '30d',
      tz: '420',
      page: 'posts/intro',
      channel: 'social',
      referrer: 'Hacker News',
      device: 'mobile',
      browser: 'Safari',
      os: 'iOS',
    });
  });

  it('builds inclusive geography and exclusion filters with their API parameter names', () => {
    const url = buildBreakdownUrl(
      {
        site: 'site-1',
        period: '7d',
        country: 'ID',
        city: 'ID:Bandung',
        excludePage: 'posts/old',
        excludeChannel: 'social',
        excludeReferrer: 'social:Hacker News',
        excludeDevice: 'tablet',
        excludeBrowser: 'Safari',
        excludeOs: 'macOS',
        excludeCountry: 'US',
        excludeCity: 'US:New York',
      },
      420,
    );
    const parsed = new URL(url, 'https://stats.example.com');

    expect(Object.fromEntries(parsed.searchParams)).toEqual({
      site: 'site-1',
      period: '7d',
      tz: '420',
      country: 'ID',
      city: 'ID:Bandung',
      excludePage: 'posts/old',
      excludeChannel: 'social',
      excludeReferrer: 'social:Hacker News',
      excludeDevice: 'tablet',
      excludeBrowser: 'Safari',
      excludeOs: 'macOS',
      excludeCountry: 'US',
      excludeCity: 'US:New York',
    });
  });

  it('includes geography and exclusion filters in the request key', () => {
    const base = { site: 'site-1', period: '7d', country: 'ID', city: 'ID:Bandung' };

    expect(breakdownRequestKey({ ...base, excludeChannel: 'social' })).not.toBe(
      breakdownRequestKey({ ...base, excludeChannel: 'search' }),
    );
    expect(breakdownRequestKey(base)).not.toBe(breakdownRequestKey({ ...base, excludeCity: 'US:Boston' }));
  });

  it('clears every report filter while preserving the site, period, and chart metric', () => {
    expect(
      clearBreakdownFilters({
        site: 'site-1',
        period: '30d',
        metric: 'views',
        page: 'posts/intro',
        channel: 'social',
        referrer: 'Hacker News',
        device: 'mobile',
        browser: 'Safari',
        os: 'iOS',
        country: 'ID',
        city: 'ID:Bandung',
        excludePage: 'posts/old',
        excludeChannel: 'search',
        excludeReferrer: 'search:Google',
        excludeDevice: 'tablet',
        excludeBrowser: 'Chrome',
        excludeOs: 'macOS',
        excludeCountry: 'US',
        excludeCity: 'US:Boston',
      }),
    ).toEqual({ site: 'site-1', period: '30d', metric: 'views' });
  });

  it('does not include a chart metric in the data request key', () => {
    const base = {
      site: 'site-1',
      period: '7d',
      page: 'posts/intro',
      channel: 'social',
      referrer: null,
      device: null,
      browser: null,
      os: null,
    };

    expect(breakdownRequestKey({ ...base, metric: 'visitors' })).toBe(
      breakdownRequestKey({ ...base, metric: 'views' }),
    );
  });

  it('patches a query while removing cleared filter keys', () => {
    expect(
      patchQuery(
        { site: 'site-1', period: '7d', page: 'posts/intro', channel: 'social', metric: 'views' },
        { page: null, channel: null, metric: 'bounce_rate' },
      ),
    ).toEqual({ site: 'site-1', period: '7d', metric: 'bounce_rate' });
  });

  it('normalizes dashboard and sites paths that end in a slash', () => {
    expect(canonicalDashboardPath('/dashboard/')).toBe('/dashboard');
    expect(canonicalDashboardPath('/dashboard/sites/')).toBe('/dashboard/sites');
    expect(canonicalDashboardPath('/dashboard/unknown/')).toBeNull();
  });

  it('routes the legacy view query to the sites page and strips other view values', () => {
    expect(normalizedDashboardRoute('/dashboard', { site: 'site-1', view: 'sites' })).toEqual({
      path: '/dashboard/sites',
      query: { site: 'site-1' },
    });
    expect(normalizedDashboardRoute('/dashboard', { view: 'stats' })).toEqual({
      path: '/dashboard',
      query: {},
    });
  });

  it('keeps only the latest request current', () => {
    const requests = createRequestSequence();
    const first = requests.begin();
    const second = requests.begin();

    expect(requests.isCurrent(first)).toBe(false);
    expect(requests.isCurrent(second)).toBe(true);

    const invalidated = requests.invalidate();
    expect(requests.isCurrent(second)).toBe(false);
    expect(requests.isCurrent(invalidated)).toBe(true);
  });
});

describe('custom reporting URLs', () => {
  const query = { site:'example.com', period:'custom', from:'2024-02-29', to:'2024-03-02', page:'about' };
  it('includes both dates in URL and request identity only for a custom range', () => {
    const url = new URL(buildBreakdownUrl(query, 330), 'https://example.com');
    expect(Object.fromEntries(url.searchParams)).toEqual({...query, tz:'330'});
    expect(breakdownRequestKey(query)).not.toBe(breakdownRequestKey({...query, from:'2024-02-28'}));
    expect(breakdownRequestKey(query)).not.toBe(breakdownRequestKey({...query, to:'2024-03-03'}));
    expect(buildBreakdownUrl({...query, period:'7d'},0)).not.toMatch(/from=|to=/);
  });
});

describe('site activity', () => {
  const now = Date.parse('2026-12-23T12:00:00Z');
  const seen = (last_view: string | null, views_24h = 0) => siteViews({ id: 'a', last_view, views_24h }, now);

  it('flags a site only after 48 hours without views', () => {
    expect(seen('2026-12-21 12:00:00')).toMatchObject({ label: '2d ago', silent: false });
    expect(seen('2026-12-21 11:59:59')).toMatchObject({ label: '2d ago', silent: true });
    expect(seen('2026-12-23 11:00:00', 4)).toMatchObject({ label: '1h ago', views24h: 4, silent: false });
  });

  it('tells a site without views from one whose views are not known yet', () => {
    expect(seen(null)).toEqual({ lastView: null, views24h: 0, label: 'No views yet', silent: false });
    expect(siteViews(undefined, now)).toEqual({ lastView: null, views24h: null, label: '—', silent: false });
  });

  it('words the time since the last view', () => {
    const minute = 60_000;
    expect([-5, 0.9, 1, 59, 60, 1439, 1440].map((minutes) => elapsedLabel(minutes * minute))).toEqual([
      'just now',
      'just now',
      '1m ago',
      '59m ago',
      '1h ago',
      '23h ago',
      '1d ago',
    ]);
  });
});
