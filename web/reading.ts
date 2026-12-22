import type { Breakdown } from '../src/types';

export const minimumMeasuredViews = 20;
export const busiestPageCount = 10;

type ReadingSample = Pick<Breakdown['reader_totals'], 'reading_views' | 'completed_reads'>;

// Match the displayed tenths of a percent so a visible tie never reads as below average.
function completionTenths(sample: ReadingSample) {
  return Math.round((1000 * sample.completed_reads) / sample.reading_views);
}

export function belowAveragePages<T extends ReadingSample & { views: number }>(pages: T[], totals: ReadingSample): T[] {
  if (!totals.reading_views) {
    return [];
  }

  const average = completionTenths(totals);
  return [...pages]
    .sort((a, b) => b.views - a.views)
    .slice(0, busiestPageCount)
    .filter((page) => page.reading_views >= minimumMeasuredViews && completionTenths(page) < average);
}
