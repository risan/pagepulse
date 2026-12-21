import { describe, expect, it } from 'vitest';
import { displayCellValue, fuzzyMatches } from './data-grid';

describe('analytics grid helpers', () => {
  it('matches fuzzy text across searchable cell values', () => {
    expect(fuzzyMatches(['newsletter', 'email campaign'], 'newsltr')).toBe(true);
    expect(fuzzyMatches(['newsletter', 'email campaign'], 'social')).toBe(false);
  });

  it('matches empty search without filtering rows', () => {
    expect(fuzzyMatches(['anything'], '  ')).toBe(true);
  });

  it('shows a dash for missing or untracked values', () => {
    expect(displayCellValue(null)).toBe('—');
    expect(displayCellValue(undefined)).toBe('—');
    expect(displayCellValue(Number.NaN)).toBe('—');
  });
});
