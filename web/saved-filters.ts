import { BREAKDOWN_FILTER_KEYS, queryString } from './dashboard-data';
import type { LocationQuery } from 'vue-router';

export type Filters = Partial<Record<(typeof BREAKDOWN_FILTER_KEYS)[number], string>>;
export interface SavedFilter {
  name: string;
  filters: Filters;
}

export function storageKey(site: string, account: string | null): string | null {
  const email = account?.trim().toLowerCase();
  return email ? 'pagepulse:filters:v1:' + JSON.stringify([site, email]) : null;
}

export function pickFilters(query: LocationQuery): Filters {
  const result: Filters = {};
  for (const key of BREAKDOWN_FILTER_KEYS) {
    const value = queryString(query, key);
    if (value) {
      result[key] = value;
    }
  }

  return result;
}

export function parseSavedFilters(raw: string | null): SavedFilter[] {
  if (!raw) {
    return [];
  }

  const entries: unknown = JSON.parse(raw);
  if (!Array.isArray(entries)) {
    throw new Error('Invalid saved filters');
  }

  const names = new Set<string>();
  return entries.map((entry) => {
    if (
      !entry ||
      typeof entry.name !== 'string' ||
      !entry.name.trim() ||
      !entry.filters ||
      typeof entry.filters !== 'object'
    ) {
      throw new Error('Invalid saved filter');
    }

    const name = entry.name.trim();
    const key = name.toLowerCase();
    if (names.has(key)) {
      throw new Error('Invalid saved filter');
    }

    names.add(key);
    const filters = pickFilters(entry.filters);
    if (!Object.keys(filters).length || Object.keys(filters).length !== Object.keys(entry.filters).length) {
      throw new Error('Invalid saved filter');
    }

    return { name, filters };
  });
}
