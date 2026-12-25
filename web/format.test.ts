import { describe, expect, it } from 'vitest';
import {
  countryName,
  formatDate,
  formatDay,
  formatDuration,
  formatMetric,
  formatPercent,
  formatRate,
  formatShare,
} from './format';

describe('formats', () => {
  it('shows a duration in minutes and two-digit seconds', () => {
    expect([0, 59.4, 60, 69, 125, null, undefined, NaN].map(formatDuration)).toEqual([
      '0s',
      '59s',
      '1m',
      '1m 09s',
      '2m 05s',
      '—',
      '—',
      '—',
    ]);
  });

  it('never shows a small share as zero', () => {
    expect([0, 0.4, 0.9, 1.4, 100, null].map(formatPercent)).toEqual(['0%', '<1%', '<1%', '1%', '100%', '—']);
    expect(formatShare(1, 1000)).toBe('<1%');
    expect(formatShare(0, 0)).toBe('0%');
  });

  it('shows each kind of metric', () => {
    expect(formatMetric('count', 1234)).toBe('1,234');
    expect(formatMetric('percent', 0.594)).toBe('59%');
    expect(formatMetric('decimal', 2)).toBe('2.0');
    expect(formatMetric('duration', 61)).toBe('1m 01s');
    expect(formatMetric('count', null)).toBe('—');
  });

  it('shows a rate with one decimal', () => {
    expect([0.1234, 1, 0, null, NaN].map(formatRate)).toEqual(['12.3%', '100%', '0%', '—', '—']);
  });

  it('shows the day of a time from the database', () => {
    expect(formatDate('2026-12-25 12:00:00')).toBe('Dec 25, 2026');
    expect([null, '', 'yesterday'].map(formatDate)).toEqual(['—', '—', '—']);
    expect(formatDay('2026-12-25')).toBe('Dec 25, 2026');
  });

  it('names a country, and keeps a code that is not one', () => {
    expect(['ID', 'us', 'T1', 'UNKNOWN', 'A1', 'XX'].map(countryName)).toEqual([
      'Indonesia',
      'United States',
      'Tor network',
      'Unknown',
      'A1',
      'XX',
    ]);
  });
});
