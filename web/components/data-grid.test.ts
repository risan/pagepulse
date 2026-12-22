import { describe, expect, it } from 'vitest';
import { displayCellValue, fuzzyMatches, gridCsvRows } from './data-grid';

describe('analytics grid helpers', () => {
  it('matches fuzzy text across searchable cell values', () => {
    expect(fuzzyMatches(['newsletter', 'email campaign'], 'newsltr')).toBe(true);
    expect(fuzzyMatches(['newsletter', 'email campaign'], 'social')).toBe(false);
  });

  it('matches empty search without filtering rows', () => {
    expect(fuzzyMatches(['anything'], '  ')).toBe(true);
  });

  it('exports the result order with raw counts and formatted report columns', () => {
    const rows = [
      { name: 'Search', views: 3245, change: 25 },
      { name: 'Direct', views: 0, change: undefined },
    ];
    expect(
      gridCsvRows(rows, [
        { id: 'views', label: 'Views', value: (row) => row.views },
        { id: 'name', label: 'Channel', value: (row) => row.name },
        {
          id: 'change',
          label: 'Change',
          value: (row) => row.change,
          format: (value) => (value == null ? '—' : `+${value}%`),
        },
      ]),
    ).toEqual([
      [3245, 'Search', '+25%'],
      [0, 'Direct', '—'],
    ]);
    expect(gridCsvRows([], [])).toEqual([]);
  });

  it('shows a dash for missing or untracked values', () => {
    expect(displayCellValue(null)).toBe('—');
    expect(displayCellValue(undefined)).toBe('—');
    expect(displayCellValue(Number.NaN)).toBe('—');
  });
});
