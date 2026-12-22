import { describe, expect, it } from 'vitest';
import { belowAveragePages } from './reading';

describe('Content performance', () => {
  const totals = { reading_views: 2000, completed_reads: 500 };
  it('compares measured views with the weighted report rate, ignoring small or equal samples', () => {
    const low = { views: 80, reading_views: 20, completed_reads: 4 };
    const zero = { views: 500, reading_views: 100, completed_reads: 0 };
    const pages = [
      low,
      zero,
      { ...low, reading_views: 19 },
      { ...low, completed_reads: 5 },
      { ...low, completed_reads: 6 },
    ];
    expect(belowAveragePages(pages, totals)).toEqual([zero, low]);
    expect(belowAveragePages(pages, { reading_views: 0, completed_reads: 0 })).toEqual([]);
  });

  it('omits a page that rounds to the same visible rate as the report', () => {
    expect(
      belowAveragePages([{ views: 758, reading_views: 699, completed_reads: 64 }], {
        reading_views: 5796,
        completed_reads: 531,
      }),
    ).toEqual([]);
  });

  it('ranks by views before applying the completion threshold', () => {
    const sample = { views: 40, reading_views: 32, completed_reads: 0 };
    const busy = Array.from({ length: 10 }, () => ({ ...sample, views: 60, completed_reads: 12 }));
    expect(belowAveragePages([sample, ...busy], totals)).toEqual([]);
  });
});
