import { describe, expect, it } from 'vitest';
import { storageKey, parseSavedFilters, pickFilters } from './saved-filters';
import { clearBreakdownFilters } from './dashboard-data';

describe('Saved filters', () => {
  it('isolates accounts and sites, storing only the active dimensions', () => {
    expect(storageKey('a', 'viewer')).not.toBe(storageKey('b', 'viewer'));
    expect(storageKey('a', 'viewer')).not.toBe(storageKey('a', 'another'));
    expect(storageKey('a', null)).toBeNull();
    expect(storageKey('a', ' Viewer ')).toBe(storageKey('a', 'viewer'));
    const filters = pickFilters({
      site: 'a',
      period: '30d',
      metric: 'views',
      from: 'ignored',
      page: 'post',
      excludeCity: 'ID:Bandung',
      excludeDevice: null,
    });
    expect(filters).toEqual({ page: 'post', excludeCity: 'ID:Bandung' });
    const saved = parseSavedFilters(JSON.stringify([{ name: 'Post', filters }]));
    const query = {
      ...clearBreakdownFilters({ site: 'a', period: '7d', device: 'mobile', excludePage: 'post' }),
      ...saved[0].filters,
    };
    expect(query).toEqual({ site: 'a', period: '7d', page: 'post', excludeCity: 'ID:Bandung' });
  });
  it('rejects duplicate names including case and whitespace variants', () => {
    for (const name of ['News', ' news ']) {
      const entries = [
        { name: 'News', filters: { page: 'one' } },
        { name, filters: { page: 'two' } },
      ];
      expect(() => parseSavedFilters(JSON.stringify(entries))).toThrow('Invalid saved filter');
    }
  });
  it('rejects malformed data, URL overrides and unexpected field types', () => {
    expect(parseSavedFilters(null)).toEqual([]);
    for (const raw of [
      'bad',
      'null',
      '[null]',
      '[{"name":"Bad","filters":{"site":"b"}}]',
      '[{"name":"Bad","filters":{"page":5}}]',
    ]) {
      expect(() => parseSavedFilters(raw)).toThrow();
    }
  });
});
