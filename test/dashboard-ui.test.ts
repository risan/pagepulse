import { describe, expect, it } from 'vitest';
import type { Breakdown } from '../src/types';
import {
  buildHeatmapGrid,
  canCompare,
  canShowLikes,
  csvText,
  heatLevel,
  metricDelta,
  resolveMetric,
  visitorCoveragePercent,
} from '../web/chart-logic';

function breakdown(overrides: Partial<Breakdown> = {}): Breakdown {
  return {
    period: '7d',
    summary: {
      views: 968,
      visitors: 9,
      views_per_visitor: 1,
      likes: 4,
      bounce_rate: 0.4,
      avg_engaged_seconds: 30,
      avg_scroll_depth: 58,
      external_views: 968,
      pages: 2,
      live_visitors: 0,
    },
    previous: {
      views: 200,
      visitors: 10,
      views_per_visitor: 2,
      likes: 2,
      bounce_rate: 0.3,
      avg_engaged_seconds: 28,
      avg_scroll_depth: 55,
      external_views: 200,
    },
    ...overrides,
  } as Breakdown;
}

describe('overview chart logic', () => {
  it('uses views when visitor IDs cover less than half of page views', () => {
    const data = breakdown();

    expect(visitorCoveragePercent(data.summary)).toBe(1);
    expect(resolveMetric(data, 'visitors', false)).toBe('views');
  });

  it('keeps a visitor metric chosen manually even when visitor ID coverage is low', () => {
    expect(resolveMetric(breakdown(), 'visitors', true)).toBe('visitors');
  });

  it('leads with visitors when visitor IDs cover at least half of page views', () => {
    const data = breakdown({
      summary: {
        views: 100,
        visitors: 25,
        views_per_visitor: 2,
        likes: 0,
        bounce_rate: 0.4,
        avg_engaged_seconds: 30,
        avg_scroll_depth: 58,
        external_views: 100,
        pages: 2,
        live_visitors: 0,
      },
    });

    expect(visitorCoveragePercent(data.summary)).toBe(50);
    expect(resolveMetric(data, null, false)).toBe('visitors');
  });

  it('compares only metrics with a meaningful previous period', () => {
    const data = breakdown();

    expect(canCompare(data, 'views')).toBe(true);
    expect(canCompare(data, 'visitors')).toBe(false);
    expect(canCompare(breakdown({ period: 'all' }), 'views')).toBe(false);
    expect(
      canCompare(breakdown({ previous: { ...data.previous, avg_engaged_seconds: null } }), 'avg_engaged_seconds'),
    ).toBe(false);
  });

  it('reports bounce changes in percentage points, including from zero, with a neutral zero change', () => {
    expect(metricDelta('bounce_rate', 0.4, 0.3)).toEqual({ text: '+10 pts', direction: 1, tone: 'bad' });
    expect(metricDelta('bounce_rate', 0.2, 0.3)).toEqual({ text: '-10 pts', direction: -1, tone: 'good' });
    expect(metricDelta('bounce_rate', 0.2, 0)).toEqual({ text: '+20 pts', direction: 1, tone: 'bad' });
    expect(metricDelta('bounce_rate', 0.25, 0.25)).toEqual({ text: 'no change', direction: 0, tone: 'flat' });
    expect(metricDelta('views', 10, 0)).toEqual({ text: 'new', direction: 1, tone: 'good' });
  });

  it('hides likes for source filters but keeps them for page and device filters', () => {
    expect(canShowLikes({})).toBe(true);
    for (const key of ['channel', 'referrer'] as const) {
      expect(canShowLikes({ [key]: 'filtered' })).toBe(false);
    }
    for (const key of ['page', 'device', 'browser', 'os'] as const) {
      expect(canShowLikes({ [key]: 'filtered' })).toBe(true);
    }
  });

  it('builds a Monday-first 7 by 24 heatmap and ignores invalid coordinates', () => {
    const grid = buildHeatmapGrid([
      { day: 0, hour: 0, views: 2 },
      { day: 6, hour: 23, views: 4 },
      { day: 7, hour: 1, views: 100 },
      { day: 1, hour: 24, views: 100 },
    ]);

    expect(grid.rows).toHaveLength(7);
    expect(grid.rows.every((row) => row.length === 24)).toBe(true);
    expect(grid.rows[0][0]).toBe(2);
    expect(grid.rows[6][23]).toBe(4);
    expect(grid.total).toBe(6);
    expect(grid.peak).toEqual({ day: 6, hour: 23, views: 4 });
  });

  it('maps heatmap values into five levels with zeros left unfilled', () => {
    expect(heatLevel(0, 10)).toBe(0);
    expect(heatLevel(1, 10)).toBe(1);
    expect(heatLevel(5, 10)).toBe(3);
    expect(heatLevel(10, 10)).toBe(5);
  });

  it('quotes CSV fields and prefixes formula-like text before download', () => {
    expect(
      csvText([
        ['Day', 'Views'],
        ['=SUM(A1:A2)', 2],
        ['A, "quoted" day', 3],
      ]),
    ).toBe('"Day","Views"\r\n"\'=SUM(A1:A2)","2"\r\n"A, ""quoted"" day","3"');
  });
});
