import { describe, expect, it } from 'vitest';
import { buildInsights, type InsightData, type PreviousPage } from '../src/insights';
import type { Breakdown, Insight, SeriesPoint, SourceGroup, Totals, TopSource } from '../src/types';

const EMPTY_TOTALS: Totals = {
  visitors: 0,
  views: 0,
  likes: 0,
  bounce_rate: null,
  avg_engaged_seconds: null,
  avg_scroll_depth: null,
  views_per_visitor: null,
  external_views: 0,
};

type Point = SeriesPoint & {
  top_source: TopSource | null;
  top_page: { slug: string; path: string; views: number } | null;
};

function point(bucket: string, visitors: number, extra: Partial<Point> = {}): Point {
  return {
    bucket,
    visitors,
    views: visitors,
    likes: 0,
    bounce_rate: null,
    avg_engaged_seconds: null,
    views_per_visitor: null,
    top_source: null,
    top_page: null,
    ...extra,
  };
}

function dayPoints(values: number[], extras: Record<number, Partial<Point>> = {}): Point[] {
  return values.map((value, index) => point(`2026-12-${14 + index}`, value, extras[index]));
}

function makeData(overrides: Partial<InsightData> = {}): InsightData {
  return {
    site: 'example.com',
    period: '7d',
    page: null,
    generated_at: '2026-12-20T12:00:00.000Z',
    ongoing: true,
    back: 0,
    previous_range: null,
    range: { from: '2026-12-14T00:00:00.000Z', to: '2026-12-20T12:00:00.000Z' },
    tz_offset: 0,
    summary: { ...EMPTY_TOTALS, pages: 0 },
    previous: EMPTY_TOTALS,
    series: { granularity: 'day', points: dayPoints([0, 0, 0, 0, 0, 0, 0]), previous: [] },
    visitor_views: 0,
    reader_totals: { reading_views: 0, completed_reads: 0, transitions: 0, exits: 0, clicks: 0, button_clicks: 0 },
    journeys: [],
    exits: [],
    outbound: [],
    buttons: [],
    missing: [],
    missing_hits: 0,
    projects: null,
    pages: [],
    entry_pages: [],
    channels: [],
    referrers: [],
    hours: [],
    engagement: { bins: [], total: 0 },
    scroll: { bins: [], total: 0 },
    campaigns: [],
    countries: [],
    cities: [],
    browsers: [],
    operating_systems: [],
    devices: [],
    ...overrides,
  };
}

// Unless a test says otherwise, no view is internal, so every view is external.
function totals(overrides: Partial<Totals>): Totals {
  return { ...EMPTY_TOTALS, ...overrides, external_views: overrides.external_views ?? overrides.views ?? 0 };
}

function summary(overrides: Partial<Totals>): InsightData['summary'] {
  return { ...totals(overrides), pages: 0 };
}

function pageRow(slug: string, views: number, overrides: Partial<InsightData['pages'][number]> = {}): InsightData['pages'][number] {
  return {
    slug,
    path: `/${slug}/`,
    views,
    visitors: views,
    avg_engaged_seconds: null,
    avg_scroll_depth: null,
    timed_views: views,
    scroll_views: 0,
    reading_views: 0,
    completed_reads: 0,
    likes: 0,
    previous_views: 0,
    ...overrides,
  };
}

function channelRow(
  channel: SourceGroup,
  views: number,
  overrides: Partial<InsightData['channels'][number]> = {}
): InsightData['channels'][number] {
  return { channel, views, visitors: views, avg_engaged_seconds: null, timed_views: views, previous_views: 0, ...overrides };
}

function referrerRow(
  name: string,
  channel: SourceGroup,
  views: number,
  previousViews: number
): InsightData['referrers'][number] {
  return { name, channel, views, previous_views: previousViews };
}

function deviceRow(name: string, views: number, avg: number | null): InsightData['devices'][number] {
  return { name, views, avg_engaged_seconds: avg, timed_views: avg === null ? 0 : views };
}

function insightOf(kind: Insight['kind'], data: InsightData, previousPages: PreviousPage[] = []): Insight | undefined {
  return buildInsights(data, previousPages).find((insight) => insight.kind === kind);
}

describe('peak', () => {
  const topSource: TopSource = { name: 'Hacker News', channel: 'social', views: 62 };

  function peakData(values: number[], extras: Record<number, Partial<Point>> = {}): InsightData {
    const visitors = values.reduce((sum, value) => sum + value, 0);
    return makeData({ summary: summary({ visitors, views: visitors }), series: { granularity: 'day', points: dayPoints(values, extras), previous: [] } });
  }

  it('names the busiest day with its source', () => {
    const data = peakData([20, 20, 20, 20, 20, 20, 86], { 6: { views: 100, top_source: topSource } });

    expect(insightOf('peak', data)).toEqual({
      kind: 'peak',
      tone: 'good',
      lead: 'Busiest day: Sun, Dec 20.',
      text: '86 visitors, 4.3× a typical day. Hacker News sent 62% of the views.',
    });
  });

  it('leaves out the source when it is Direct or under 30% of the views', () => {
    const direct = peakData([20, 20, 20, 20, 20, 20, 86], {
      6: { views: 100, top_source: { name: 'Direct', channel: 'direct', views: 80 } },
    });
    const small = peakData([20, 20, 20, 20, 20, 20, 86], {
      6: { views: 100, top_source: { name: 'Hacker News', channel: 'social', views: 29 } },
    });
    const edge = peakData([20, 20, 20, 20, 20, 20, 86], {
      6: { views: 100, top_source: { name: 'Hacker News', channel: 'social', views: 30 } },
    });

    expect(insightOf('peak', direct)?.text).toBe('86 visitors, 4.3× a typical day.');
    expect(insightOf('peak', small)?.text).toBe('86 visitors, 4.3× a typical day.');
    expect(insightOf('peak', edge)?.text).toBe('86 visitors, 4.3× a typical day. Hacker News sent 30% of the views.');
  });

  it('says a typical day had none instead of dividing by zero', () => {
    const data = peakData([0, 0, 0, 0, 0, 0, 12]);

    expect(insightOf('peak', data)?.text).toBe('12 visitors. A typical day had none.');
  });

  it('is inclusive at exactly twice the typical value', () => {
    expect(insightOf('peak', peakData([20, 20, 20, 20, 20, 20, 40]))).toBeDefined();
  });

  it('needs at least twice the typical value', () => {
    expect(insightOf('peak', peakData([20, 20, 20, 20, 20, 20, 39]))).toBeUndefined();
  });

  it('needs at least 10', () => {
    expect(insightOf('peak', peakData([0, 0, 0, 0, 0, 0, 9]))).toBeUndefined();
    expect(insightOf('peak', peakData([0, 0, 0, 0, 0, 0, 10]))).toBeDefined();
  });

  it('counts empty buckets when finding the typical value', () => {
    const data = peakData([0, 0, 0, 0, 5, 5, 11]);

    expect(insightOf('peak', data)?.text).toBe('11 visitors. A typical day had none.');
  });

  it('uses views when the site has no visitor hashes', () => {
    const points = dayPoints([0, 0, 0, 0, 0, 0, 0]).map((p, i) => ({ ...p, views: i === 6 ? 30 : 5 }));
    const data = makeData({ summary: summary({ visitors: 0, views: 60 }), series: { granularity: 'day', points, previous: [] } });

    expect(insightOf('peak', data)?.text).toBe('30 views, 6.0× a typical day.');
  });

  it('links the top page from the busiest bucket', () => {
    const data = peakData([20, 20, 20, 20, 20, 20, 86], {
      6: { views: 100, top_page: { slug: 'posts/peak', path: '/posts/peak/', views: 60 } },
    });

    expect(insightOf('peak', data)).toEqual({
      kind: 'peak',
      tone: 'good',
      lead: 'Busiest day: Sun, Dec 20.',
      text: '86 visitors, 4.3× a typical day. /posts/peak/ led with 60 views.',
      page: 'posts/peak',
    });
  });

  it('names the leading page and source without bucket wording', () => {
    const data = peakData([20, 20, 20, 20, 20, 20, 86], {
      6: {
        views: 100,
        top_source: topSource,
        top_page: { slug: 'posts/peak', path: '/posts/peak/', views: 60 },
      },
    });

    expect(insightOf('peak', data)?.text).toBe(
      '86 visitors, 4.3× a typical day. /posts/peak/ led with 60 views. Hacker News sent 62% of all views.'
    );
  });

  it('names hours and months', () => {
    const hours = Array.from({ length: 24 }, (_, hour) => point(`2026-12-20 ${String(hour).padStart(2, '0')}:00`, hour === 14 ? 30 : 5));
    const hourly = makeData({
      period: '24h',
      summary: summary({ visitors: 150 }),
      series: { granularity: 'hour', points: hours, previous: [] },
    });
    const months = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
    const monthly = makeData({
      period: '12mo',
      summary: summary({ visitors: 200 }),
      series: {
        granularity: 'month',
        points: months.map((bucket, index) => point(bucket, index === 11 ? 100 : 10)),
        previous: [],
      },
    });

    expect(insightOf('peak', hourly)).toMatchObject({ lead: 'Busiest hour: 14:00.', text: '30 visitors, 6.0× a typical hour.' });
    expect(insightOf('peak', monthly)).toMatchObject({ lead: 'Busiest month: December.', text: '100 visitors, 10.0× a typical month.' });
  });

  it('includes the year in all-time monthly peaks', () => {
    const data = makeData({
      period: 'all',
      summary: summary({ visitors: 0, views: 100 }),
      series: {
        granularity: 'month',
        points: [point('2026-11', 0), point('2026-12', 0, { views: 100 })],
        previous: [],
      },
    });

    expect(insightOf('peak', data)?.lead).toBe('Busiest month: December 2026.');
  });

  it('does not report a peak when all-time data has only one bucket', () => {
    const data = makeData({
      period: 'all',
      summary: summary({ visitors: 0, views: 100 }),
      series: {
        granularity: 'month',
        points: [point('2026-12', 0, { views: 100 })],
        previous: [],
      },
    });

    expect(insightOf('peak', data)).toBeUndefined();
  });

  it('formats large numbers with a thousands separator', () => {
    const data = peakData([1000, 1000, 1000, 1000, 1000, 1000, 4300]);

    expect(insightOf('peak', data)?.text).toBe('4,300 visitors, 4.3× a typical day.');
  });
});

describe('new_source', () => {
  function sources(helloViews: number, overrides: Partial<InsightData> = {}): InsightData {
    return makeData({
      summary: summary({ views: 100 }),
      previous: totals({ views: 50 }),
      referrers: [
        referrerRow('Google', 'search', 30, 20),
        referrerRow('Hacker News', 'social', helloViews, 0),
        referrerRow('Reddit', 'social', 6, 0),
      ],
      ...overrides,
    });
  }

  it('names the largest referrer that sent nothing before', () => {
    expect(insightOf('new_source', sources(41))).toEqual({
      kind: 'new_source',
      tone: 'good',
      lead: 'New source: Hacker News.',
      text: 'It sent 41 views. It sent none in the previous 7 days.',
    });
  });

  it('uses the period in the sentence', () => {
    expect(insightOf('new_source', sources(41, { period: 'custom' }))?.text).toContain('the previous period');
    expect(insightOf('new_source', sources(41, { period: '12mo' }))?.text).toBe(
      'It sent 41 views. It sent none in the previous 12 months.'
    );
  });

  it('needs at least 5 views, and a previous period with views', () => {
    expect(insightOf('new_source', sources(4, { referrers: [referrerRow('Hacker News', 'social', 4, 0)] }))).toBeUndefined();
    expect(insightOf('new_source', sources(5, { referrers: [referrerRow('Hacker News', 'social', 5, 0)] }))).toBeDefined();
    expect(insightOf('new_source', sources(41, { previous: totals({ views: 0 }) }))).toBeUndefined();
  });
});

describe('rising_page', () => {
  function rising(views: number, previous: number, overrides: Partial<InsightData> = {}): InsightData {
    return makeData({
      summary: summary({ views: 200 }),
      previous: totals({ views: 100 }),
      pages: [pageRow('posts/x', views, { previous_views: previous })],
      ...overrides,
    });
  }

  it('names the page with the biggest gain', () => {
    const data = rising(48, 12, {
      pages: [pageRow('posts/small', 20, { previous_views: 5 }), pageRow('posts/x', 48, { previous_views: 12 })],
    });

    expect(insightOf('rising_page', data)).toEqual({
      kind: 'rising_page',
      tone: 'good',
      lead: 'Rising: /posts/x/.',
      text: 'Views went from 12 to 48.',
      page: 'posts/x',
    });
  });

  it('words a page that had no views before', () => {
    expect(insightOf('rising_page', rising(48, 0, { period: 'custom' }))?.text).toContain('the previous period');
    expect(insightOf('rising_page', rising(48, 0))?.text).toBe(
      'It had no views in the previous 7 days. It has 48 now.'
    );
  });

  it('is inclusive at the thresholds', () => {
    expect(insightOf('rising_page', rising(20, 10))).toBeDefined();
    expect(insightOf('rising_page', rising(10, 0))).toBeDefined();
  });

  it('needs 10 views, double the previous views and a gain of 10', () => {
    expect(insightOf('rising_page', rising(9, 0))).toBeUndefined();
    expect(insightOf('rising_page', rising(25, 14))).toBeUndefined();
    expect(insightOf('rising_page', rising(18, 9))).toBeUndefined();
  });

  it('needs a previous period with views and no page filter', () => {
    expect(insightOf('rising_page', rising(48, 12, { previous: totals({ views: 0 }) }))).toBeUndefined();
    expect(insightOf('rising_page', rising(48, 12, { page: 'posts/x' }))).toBeUndefined();
  });
});

describe('ai_assistants', () => {
  function ai(views: number, previous: number, overrides: Partial<InsightData> = {}): InsightData {
    return makeData({
      summary: summary({ views: 233 }),
      channels: [channelRow('search', 100), channelRow('ai', views, { previous_views: previous })],
      referrers: [referrerRow('Perplexity', 'ai', 5, 0), referrerRow('ChatGPT', 'ai', 9, 0), referrerRow('Google', 'search', 100, 0)],
      ...overrides,
    });
  }

  it('shows the count, share, top assistant and the rise', () => {
    expect(insightOf('ai_assistants', ai(14, 4))).toEqual({
      kind: 'ai_assistants',
      tone: 'good',
      lead: 'AI assistants send readers.',
      text: '14 views (6%) came from AI assistants, most from ChatGPT. Up from 4.',
    });
  });

  it('leaves out "Up from" when the previous count is not lower', () => {
    expect(insightOf('ai_assistants', ai(14, 14))?.text).toBe('14 views (6%) came from AI assistants, most from ChatGPT.');
    expect(insightOf('ai_assistants', ai(14, 20))?.text).toBe('14 views (6%) came from AI assistants, most from ChatGPT.');
  });

  it('takes the share of views from outside the site, like the Sources list', () => {
    const data = ai(10, 0, { summary: summary({ views: 100, external_views: 70 }), referrers: [] });

    expect(insightOf('ai_assistants', data)?.text).toBe('10 views (14%) came from AI assistants.');
  });

  it('leaves out the top assistant when none is listed', () => {
    expect(insightOf('ai_assistants', ai(14, 0, { referrers: [] }))?.text).toBe('14 views (6%) came from AI assistants.');
  });

  it('needs at least 3 views', () => {
    expect(insightOf('ai_assistants', ai(3, 0))).toBeDefined();
    expect(insightOf('ai_assistants', ai(2, 0))).toBeUndefined();
  });
});

describe('deep_read', () => {
  function pagesForDeepRead(avg: number, views: number = 10): InsightData['pages'] {
    return [
      pageRow('a', 100, { avg_engaged_seconds: 80 }),
      pageRow('b', 90, { avg_engaged_seconds: 90 }),
      pageRow('c', 80, { avg_engaged_seconds: 100 }),
      pageRow('d', 70, { avg_engaged_seconds: 100 }),
      pageRow('e', 60, { avg_engaged_seconds: 100 }),
      pageRow('f', 50, { avg_engaged_seconds: 100 }),
      pageRow('posts/x', views, { avg_engaged_seconds: avg }),
    ];
  }

  function reading(avg: number, siteAverage: number = 96, views: number = 10): InsightData {
    return makeData({
      summary: summary({ views: 456, avg_engaged_seconds: siteAverage }),
      pages: pagesForDeepRead(avg, views),
    });
  }

  it('names the page readers stay on longest, and says when it is low by views', () => {
    expect(insightOf('deep_read', reading(250))).toEqual({
      kind: 'deep_read',
      tone: 'good',
      lead: 'Read closely: /posts/x/.',
      text: 'Readers stay 4m 10s on it, 2.6× your average. It is only #7 by views.',
      page: 'posts/x',
    });
  });

  it('does not say "only" for a page in the top 3', () => {
    const data = makeData({
      summary: summary({ views: 100, avg_engaged_seconds: 96 }),
      pages: [pageRow('posts/x', 50, { avg_engaged_seconds: 250 }), pageRow('b', 30), pageRow('c', 20)],
    });

    expect(insightOf('deep_read', data)?.text).toBe('Readers stay 4m 10s on it, 2.6× your average.');
  });

  it('says "only" from rank 4', () => {
    const data = makeData({
      summary: summary({ views: 100, avg_engaged_seconds: 96 }),
      pages: [pageRow('a', 50), pageRow('b', 30), pageRow('c', 20), pageRow('posts/x', 10, { avg_engaged_seconds: 250 })],
    });

    expect(insightOf('deep_read', data)?.text).toBe('Readers stay 4m 10s on it, 2.6× your average. It is only #4 by views.');
  });

  it('needs 1.5 times the site average', () => {
    expect(insightOf('deep_read', reading(144))).toBeDefined();
    expect(insightOf('deep_read', reading(143))).toBeUndefined();
  });

  it('needs at least 60 seconds', () => {
    function slow(avg: number): InsightData {
      return makeData({
        summary: summary({ views: 10, avg_engaged_seconds: 30 }),
        pages: [pageRow('posts/x', 10, { avg_engaged_seconds: avg })],
      });
    }

    expect(insightOf('deep_read', slow(60))).toBeDefined();
    expect(insightOf('deep_read', slow(59))).toBeUndefined();
  });

  it('needs at least 10 timed views, a site average and no page filter', () => {
    expect(insightOf('deep_read', reading(250, 96, 9))).toBeUndefined();
    expect(insightOf('deep_read', reading(250, 96, 10))).toBeDefined();
    const fewTimedViews = reading(250, 96, 50);
    fewTimedViews.pages[fewTimedViews.pages.length - 1].timed_views = 9;
    expect(insightOf('deep_read', fewTimedViews)).toBeUndefined();
    expect(insightOf('deep_read', { ...reading(250), summary: summary({ views: 456, avg_engaged_seconds: null }) })).toBeUndefined();
    expect(insightOf('deep_read', { ...reading(250), page: 'posts/x' })).toBeUndefined();
  });
});

describe('read_to_end', () => {
  function readingDepth(depth: number, scrollViews: number = 10): InsightData {
    return makeData({ pages: [pageRow('posts/deep', 20, { avg_scroll_depth: depth, scroll_views: scrollViews })] });
  }

  it('names the page with the highest qualifying scroll depth and links it', () => {
    const data = makeData({
      pages: [
        pageRow('posts/other', 30, { avg_scroll_depth: 80, scroll_views: 12 }),
        pageRow('posts/deep', 20, { avg_scroll_depth: 92, scroll_views: 10 }),
      ],
    });

    expect(insightOf('read_to_end', data)).toEqual({
      kind: 'read_to_end',
      tone: 'good',
      lead: 'Deep scrolling on /posts/deep/.',
      text: 'Average depth was 92% across 10 measured page views.',
      page: 'posts/deep',
    });
  });

  it('needs at least 75% average depth and 10 scroll views', () => {
    expect(insightOf('read_to_end', readingDepth(74.9, 10))).toBeUndefined();
    expect(insightOf('read_to_end', readingDepth(75, 10))).toBeDefined();
    expect(insightOf('read_to_end', readingDepth(90, 9))).toBeUndefined();
  });
});

describe('early_dropoff', () => {
  function shallow(depth: number, scrollViews: number = 10): InsightData {
    return makeData({ pages: [pageRow('posts/early', 20, { avg_scroll_depth: depth, scroll_views: scrollViews })] });
  }

  it('names the page with the lowest qualifying scroll depth and links it', () => {
    const data = makeData({
      pages: [
        pageRow('posts/other', 30, { avg_scroll_depth: 34, scroll_views: 11 }),
        pageRow('posts/early', 20, { avg_scroll_depth: 21, scroll_views: 10 }),
      ],
    });

    expect(insightOf('early_dropoff', data)).toEqual({
      kind: 'early_dropoff',
      tone: 'bad',
      lead: 'Short scrolls on /posts/early/.',
      text: 'Average depth was 21% across 10 measured page views.',
      page: 'posts/early',
    });
  });

  it('needs less than 35% average depth and 10 scroll views', () => {
    expect(insightOf('early_dropoff', shallow(35, 10))).toBeUndefined();
    expect(insightOf('early_dropoff', shallow(34, 10))).toBeDefined();
    expect(insightOf('early_dropoff', shallow(20, 9))).toBeUndefined();
  });
});

describe('channel_shift', () => {
  function shift(searchNow: number, searchBefore: number, overrides: Partial<InsightData> = {}): InsightData {
    return makeData({
      summary: summary({ views: 100 }),
      previous: totals({ views: 100 }),
      channels: [
        channelRow('search', searchNow, { previous_views: searchBefore }),
        channelRow('social', 20, { previous_views: 25 }),
      ],
      ...overrides,
    });
  }

  it('reports more visits from a channel', () => {
    expect(insightOf('channel_shift', shift(45, 28))).toEqual({
      kind: 'channel_shift',
      tone: 'good',
      lead: 'More visits from search.',
      text: 'Search brought 45% of views, up from 28%.',
    });
  });

  it('takes shares of views from outside the site, like the Sources list', () => {
    const data = shift(45, 28, {
      summary: summary({ views: 130, external_views: 100 }),
      previous: totals({ views: 140, external_views: 100 }),
    });

    expect(insightOf('channel_shift', data)?.text).toBe('Search brought 45% of views, up from 28%.');
  });

  it('reports fewer visits as neutral', () => {
    const data = makeData({
      summary: summary({ views: 100 }),
      previous: totals({ views: 100 }),
      channels: [channelRow('social', 20, { previous_views: 40 }), channelRow('search', 45, { previous_views: 42 })],
    });

    expect(insightOf('channel_shift', data)).toEqual({
      kind: 'channel_shift',
      tone: 'neutral',
      lead: 'Fewer visits from social.',
      text: 'Social brought 20% of views, down from 40%.',
    });
  });

  it('writes direct visits and AI assistants naturally', () => {
    const direct = makeData({
      summary: summary({ views: 100 }),
      previous: totals({ views: 100 }),
      channels: [channelRow('direct', 60, { previous_views: 30 })],
    });
    const ai = makeData({
      summary: summary({ views: 100 }),
      previous: totals({ views: 100 }),
      channels: [channelRow('ai', 30, { previous_views: 10 })],
    });

    expect(insightOf('channel_shift', direct)).toMatchObject({
      lead: 'More direct visits.',
      text: 'Direct visits brought 60% of views, up from 30%.',
    });
    expect(insightOf('channel_shift', ai)).toMatchObject({
      lead: 'More visits from AI assistants.',
      text: 'AI assistants brought 30% of views, up from 10%.',
    });
  });

  it('needs a share change of 10 points', () => {
    expect(insightOf('channel_shift', shift(45, 35))).toBeDefined();
    expect(insightOf('channel_shift', shift(45, 36))).toBeUndefined();
  });

  it('needs 20 views in both periods', () => {
    expect(insightOf('channel_shift', shift(45, 28, { previous: totals({ views: 19 }) }))).toBeUndefined();
    expect(insightOf('channel_shift', shift(45, 28, { summary: summary({ views: 19 }) }))).toBeUndefined();
    expect(insightOf('channel_shift', shift(45, 28, { previous: totals({ views: 20 }) }))).toBeDefined();
  });

  it('skips a channel with fewer than 10 views in both periods', () => {
    const data = makeData({
      summary: summary({ views: 100 }),
      previous: totals({ views: 100 }),
      channels: [channelRow('campaign', 9, { previous_views: 0 })],
    });

    expect(insightOf('channel_shift', data)).toBeUndefined();
  });
});

describe('fading_page', () => {
  const before: PreviousPage[] = [{ slug: 'posts/x', path: '/posts/x/', views: 40 }];

  it('names the previous top page that lost the most', () => {
    const data = makeData({ pages: [pageRow('posts/x', 12), pageRow('posts/y', 90)] });
    const pagesBefore: PreviousPage[] = [...before, { slug: 'posts/z', path: '/posts/z/', views: 25 }];

    expect(insightOf('fading_page', data, pagesBefore)).toEqual({
      kind: 'fading_page',
      tone: 'bad',
      lead: 'Fading: /posts/x/.',
      text: 'Views fell from 40 to 12.',
      page: 'posts/x',
    });
  });

  it('counts a page that is no longer listed as zero views', () => {
    expect(insightOf('fading_page', makeData(), before)?.text).toBe('Views fell from 40 to 0.');
  });

  it('skips a page missing from a full list, since its views are unknown', () => {
    const others = Array.from({ length: 50 }, (_, index) => pageRow(`posts/other-${index}`, 20));

    expect(insightOf('fading_page', makeData({ pages: others }), before)).toBeUndefined();
  });

  it('is inclusive at half and at 20 views', () => {
    expect(insightOf('fading_page', makeData({ pages: [pageRow('posts/x', 20)] }), before)).toBeDefined();
    expect(insightOf('fading_page', makeData(), [{ slug: 'posts/x', path: '/posts/x/', views: 20 }])).toBeDefined();
  });

  it('needs the views to fall to half or less, from at least 20', () => {
    expect(insightOf('fading_page', makeData({ pages: [pageRow('posts/x', 21)] }), before)).toBeUndefined();
    expect(insightOf('fading_page', makeData(), [{ slug: 'posts/x', path: '/posts/x/', views: 19 }])).toBeUndefined();
  });

  it('is skipped with a page filter', () => {
    expect(insightOf('fading_page', makeData({ page: 'posts/x' }), before)).toBeUndefined();
  });
});

describe('all-time comparisons', () => {
  it('omits previous-period claims when there is no previous all-time window', () => {
    const data = makeData({
      period: 'all',
      summary: summary({ views: 100, external_views: 100 }),
      previous: totals({ views: 40, external_views: 40 }),
      pages: [pageRow('posts/x', 40, { previous_views: 10 })],
      channels: [
        channelRow('search', 50, { previous_views: 10 }),
        channelRow('social', 40, { previous_views: 30 }),
        channelRow('ai', 10, { previous_views: 2 }),
      ],
      referrers: [referrerRow('Hacker News', 'social', 10, 0), referrerRow('ChatGPT', 'ai', 10, 2)],
    });

    expect(insightOf('new_source', data)).toBeUndefined();
    expect(insightOf('rising_page', data)).toBeUndefined();
    expect(insightOf('channel_shift', data)).toBeUndefined();
    expect(insightOf('fading_page', data, [{ slug: 'old', path: '/old/', views: 40 }])).toBeUndefined();
    expect(insightOf('ai_assistants', data)?.text).not.toContain('Up from');
  });
});

describe('device_gap', () => {
  function devices(desktop: number | null, mobile: number | null, mobileViews: number = 60): InsightData {
    return makeData({ devices: [deviceRow('desktop', 100, desktop), deviceRow('mobile', mobileViews, mobile)] });
  }

  it('says which readers leave sooner', () => {
    expect(insightOf('device_gap', devices(130, 48))).toEqual({
      kind: 'device_gap',
      tone: 'neutral',
      lead: 'Mobile readers leave sooner.',
      text: 'They stay 48s on average. Desktop readers stay 2m 10s.',
    });
    expect(insightOf('device_gap', devices(48, 130))).toMatchObject({
      lead: 'Desktop readers leave sooner.',
      text: 'They stay 48s on average. Mobile readers stay 2m 10s.',
    });
  });

  it('needs a ratio of 1.5', () => {
    expect(insightOf('device_gap', devices(90, 60))).toBeDefined();
    expect(insightOf('device_gap', devices(89, 60))).toBeUndefined();
  });

  it('needs 10 timed views and an average for both', () => {
    expect(insightOf('device_gap', devices(130, 48, 9))).toBeUndefined();
    expect(insightOf('device_gap', devices(130, 48, 10))).toBeDefined();
    expect(insightOf('device_gap', devices(130, null))).toBeUndefined();
    const fewTimedViews = devices(130, 48);
    fewTimedViews.devices[0].timed_views = 9;
    expect(insightOf('device_gap', fewTimedViews)).toBeUndefined();
  });
});

describe('channel_gap', () => {
  function gap(searchAverage: number): InsightData {
    return makeData({
      channels: [
        channelRow('direct', 50, { avg_engaged_seconds: 10 }),
        channelRow('search', 40, { avg_engaged_seconds: searchAverage }),
        channelRow('social', 30, { avg_engaged_seconds: 88 }),
        channelRow('ai', 9, { avg_engaged_seconds: 5 }),
        channelRow('other', 20, { avg_engaged_seconds: null }),
      ],
    });
  }

  it('compares the longest and shortest reading channel', () => {
    expect(insightOf('channel_gap', gap(185))).toEqual({
      kind: 'channel_gap',
      tone: 'neutral',
      lead: 'Visitors from search read longest.',
      text: 'They stay 3m 05s, 2.1× longer than visitors from social (1m 28s).',
    });
  });

  it('needs a ratio of 2', () => {
    expect(insightOf('channel_gap', gap(176))).toBeDefined();
    expect(insightOf('channel_gap', gap(175))).toBeUndefined();
  });

  it('needs two channels with 10 timed views and an average', () => {
    const data = makeData({
      channels: [
        channelRow('search', 40, { avg_engaged_seconds: 300 }),
        channelRow('social', 9, { avg_engaged_seconds: 20 }),
      ],
    });
    const fewTimedViews = makeData({
      channels: [
        channelRow('search', 40, { avg_engaged_seconds: 300 }),
        channelRow('social', 40, { avg_engaged_seconds: 20, timed_views: 9 }),
      ],
    });

    expect(insightOf('channel_gap', data)).toBeUndefined();
    expect(insightOf('channel_gap', fewTimedViews)).toBeUndefined();
  });
});

describe('top_page_share', () => {
  function share(topViews: number, others: number[] = [31, 15]): InsightData {
    return makeData({
      summary: summary({ views: 100 }),
      pages: [topViews, ...others].map((views, index) => pageRow(index === 0 ? 'posts/x' : `p${index}`, views)),
    });
  }

  it('names a page with 40% or more of all views', () => {
    expect(insightOf('top_page_share', share(54, [30, 16]))).toEqual({
      kind: 'top_page_share',
      tone: 'neutral',
      lead: 'One page brings a large share of views.',
      text: '/posts/x/ brought 54% of all views.',
      page: 'posts/x',
    });
    expect(insightOf('top_page_share', share(40, [30, 30]))).toBeDefined();
  });

  it('needs 40% and three pages', () => {
    expect(insightOf('top_page_share', share(39, [31, 30]))).toBeUndefined();
    expect(insightOf('top_page_share', share(54, [30]))).toBeUndefined();
  });

  it('is skipped with a page filter', () => {
    expect(insightOf('top_page_share', { ...share(54, [30, 16]), page: 'posts/x' })).toBeUndefined();
  });
});

describe('quick_exits', () => {
  function exits(total: number, quick: number): InsightData {
    return makeData({ engagement: { bins: [{ label: 'Under 10s', min_seconds: 0, max_seconds: 10, views: quick }], total } });
  }

  it('reports a large share of very short visits', () => {
    expect(insightOf('quick_exits', exits(100, 41))).toEqual({
      kind: 'quick_exits',
      tone: 'bad',
      lead: 'Quick exits.',
      text: '41% of page views ended within 10 seconds.',
    });
    expect(insightOf('quick_exits', exits(100, 40))).toBeDefined();
  });

  it('needs 40% and at least 20 timed page views', () => {
    expect(insightOf('quick_exits', exits(100, 39))).toBeUndefined();
    expect(insightOf('quick_exits', exits(20, 8))).toBeDefined();
    expect(insightOf('quick_exits', exits(19, 19))).toBeUndefined();
  });
});

describe('best_time', () => {
  const tuesday = [
    { day: 1, hour: 13, views: 20 },
    { day: 1, hour: 14, views: 15 },
    { day: 1, hour: 15, views: 10 },
    { day: 3, hour: 9, views: 6 },
  ];

  it('names the busiest weekday and 3-hour window with the viewer’s offset', () => {
    expect(insightOf('best_time', makeData({ hours: tuesday, tz_offset: 420 }))).toEqual({
      kind: 'best_time',
      tone: 'neutral',
      lead: 'Best time to publish.',
      text: 'Most views come on Tuesdays, between 13:00 and 16:00 (UTC+7).',
    });
  });

  it('writes the offset in the usual forms', () => {
    expect(insightOf('best_time', makeData({ hours: tuesday, tz_offset: 0 }))?.text).toContain('(UTC)');
    expect(insightOf('best_time', makeData({ hours: tuesday, tz_offset: 330 }))?.text).toContain('(UTC+5:30)');
    expect(insightOf('best_time', makeData({ hours: tuesday, tz_offset: -180 }))?.text).toContain('(UTC−3)');
  });

  it('wraps a window past midnight', () => {
    const night = [
      { day: 6, hour: 23, views: 20 },
      { day: 6, hour: 0, views: 20 },
      { day: 6, hour: 1, views: 20 },
      { day: 2, hour: 12, views: 5 },
    ];

    expect(insightOf('best_time', makeData({ hours: night }))?.text).toBe(
      'Most views come on Sundays, between 23:00 and 02:00 (UTC).'
    );
  });

  it('skips weekday advice for a single custom day', () => {
    const report = makeData({ period: 'custom', hours: tuesday });
    expect(insightOf('best_time', report)).toBeDefined();
    report.series.granularity = 'hour';
    expect(insightOf('best_time', report)).toBeUndefined();
  });

  it('needs 50 views and a period longer than 24 hours', () => {
    expect(insightOf('best_time', makeData({ hours: [{ day: 1, hour: 13, views: 49 }] }))).toBeUndefined();
    expect(insightOf('best_time', makeData({ hours: [{ day: 1, hour: 13, views: 50 }] }))).toBeDefined();
    expect(insightOf('best_time', makeData({ hours: [{ day: 1, hour: 13, views: 80 }], period: '24h' }))).toBeUndefined();
  });
});

describe('buildInsights', () => {
  function busy(): { data: InsightData; previousPages: PreviousPage[] } {
    const pages = [
      pageRow('posts/rising', 60, { previous_views: 12 }),
      pageRow('b', 50),
      pageRow('c', 40),
      pageRow('posts/deep', 30, { avg_engaged_seconds: 300 }),
    ];
    const data = makeData({
      summary: summary({ visitors: 206, views: 206, avg_engaged_seconds: 90 }),
      previous: totals({ views: 100 }),
      series: { granularity: 'day', points: dayPoints([20, 20, 20, 20, 20, 20, 86]), previous: [] },
      pages,
      channels: [channelRow('search', 100, { previous_views: 20 }), channelRow('ai', 14, { previous_views: 4 })],
      referrers: [referrerRow('Hacker News', 'social', 41, 0)],
      devices: [deviceRow('desktop', 100, 130), deviceRow('mobile', 60, 48)],
      engagement: { bins: [{ label: 'Under 10s', min_seconds: 0, max_seconds: 10, views: 50 }], total: 100 },
      hours: [{ day: 1, hour: 13, views: 60 }],
    });

    return { data, previousPages: [{ slug: 'old', path: '/old/', views: 40 }] };
  }

  it('returns at most five, in priority order', () => {
    const { data, previousPages } = busy();

    expect(buildInsights(data, previousPages).map((insight) => insight.kind)).toEqual([
      'peak',
      'new_source',
      'rising_page',
      'ai_assistants',
      'deep_read',
    ]);
  });

  it('keeps one insight per kind and the table order when fewer fire', () => {
    const { data, previousPages } = busy();
    const quiet = { ...data, series: { ...data.series, points: dayPoints([30, 30, 30, 30, 30, 30, 30]) }, pages: data.pages.slice(0, 1) };
    const kinds = buildInsights(quiet, previousPages).map((insight) => insight.kind);

    expect(kinds).toEqual(['new_source', 'rising_page', 'ai_assistants', 'channel_shift', 'fading_page']);
    expect(new Set(kinds).size).toBe(kinds.length);
  });

  it('skips the page-based kinds with a page filter', () => {
    const { data, previousPages } = busy();
    const kinds = buildInsights({ ...data, page: 'posts/rising' }, previousPages).map((insight) => insight.kind);

    for (const skipped of ['rising_page', 'deep_read', 'fading_page', 'top_page_share']) {
      expect(kinds).not.toContain(skipped);
    }
  });

  it('gives nothing for an empty site', () => {
    expect(buildInsights(makeData(), [])).toEqual([]);
  });

  it('never uses exclamation marks', () => {
    const { data, previousPages } = busy();
    const all = buildInsights(data, previousPages).map((insight) => `${insight.lead} ${insight.text}`);

    expect(all.join(' ')).not.toContain('!');
  });
});

describe('type', () => {
  it('is part of the breakdown JSON', () => {
    const insights: Breakdown['insights'] = [];

    expect(insights).toEqual([]);
  });
});
