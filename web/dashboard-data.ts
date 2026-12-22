import type { LocationQuery, LocationQueryRaw } from 'vue-router';
import type { Period } from '../src/types';

const PERIODS: Period[] = ['24h', '7d', '30d', '90d', '12mo', 'all', 'custom'];
export const BREAKDOWN_FILTER_KEYS = [
  'page',
  'channel',
  'referrer',
  'device',
  'browser',
  'os',
  'country',
  'city',
  'excludePage',
  'excludeChannel',
  'excludeReferrer',
  'excludeDevice',
  'excludeBrowser',
  'excludeOs',
  'excludeCountry',
  'excludeCity',
] as const;

type DashboardQuery = Record<string, string | string[] | null | undefined>;

export function queryString(query: DashboardQuery | LocationQuery, key: string): string | null {
  const value = query[key];

  if (typeof value !== 'string' || value === '') {
    return null;
  }

  return value;
}

export function canonicalDashboardPath(path: string): string | null {
  const trimmedPath = path.replace(/\/+$/, '') || '/';

  if (trimmedPath !== path && (trimmedPath === '/dashboard' || trimmedPath === '/dashboard/sites')) {
    return trimmedPath;
  }

  return null;
}

export function normalizedDashboardRoute(
  path: string,
  query: DashboardQuery | LocationQuery,
): { path: string; query: LocationQueryRaw } | null {
  const canonicalPath = canonicalDashboardPath(path);

  if (canonicalPath) {
    return { path: canonicalPath, query: { ...query } };
  }

  const legacyView = queryString(query, 'view');

  if (path === '/dashboard' && legacyView === 'sites') {
    return { path: '/dashboard/sites', query: patchQuery(query, { view: null }) };
  }

  if (legacyView) {
    return { path, query: patchQuery(query, { view: null }) };
  }

  return null;
}

export function normalizedPeriod(query: DashboardQuery | LocationQuery): Period {
  const value = queryString(query, 'period');
  const period = value === '1d' ? '24h' : value;

  if (period && PERIODS.includes(period as Period)) {
    return period as Period;
  }

  return '7d';
}

export function patchQuery(
  query: DashboardQuery | LocationQuery,
  patch: Record<string, string | null>,
): LocationQueryRaw {
  const next: LocationQueryRaw = { ...query };

  for (const [key, value] of Object.entries(patch)) {
    if (value === null || value === '') {
      delete next[key];
    } else {
      next[key] = value;
    }
  }

  return next;
}

export function clearBreakdownFilters(query: DashboardQuery | LocationQuery): LocationQueryRaw {
  const patch: Record<string, null> = {};

  for (const key of BREAKDOWN_FILTER_KEYS) {
    patch[key] = null;
  }

  return patchQuery(query, patch);
}

function reportParams(query: DashboardQuery | LocationQuery): URLSearchParams {
  const params = new URLSearchParams();
  const period = normalizedPeriod(query);
  params.set('site', queryString(query, 'site') ?? '');
  params.set('period', period);
  if (period === 'custom') {
    params.set('from', queryString(query, 'from') ?? '');
    params.set('to', queryString(query, 'to') ?? '');
  }

  for (const key of BREAKDOWN_FILTER_KEYS) {
    const value = queryString(query, key);
    if (value) {
      params.set(key, value);
    }
  }

  return params;
}

export function buildBreakdownUrl(query: DashboardQuery | LocationQuery, tzOffset: number): string {
  const params = reportParams(query);
  params.set('tz', String(tzOffset));
  return `/dashboard/api/breakdown?${params.toString()}`;
}

export function breakdownRequestKey(query: DashboardQuery | LocationQuery): string {
  return reportParams(query).toString();
}

export function createRequestSequence() {
  let sequence = 0;

  return {
    begin() {
      sequence += 1;
      return sequence;
    },
    invalidate() {
      sequence += 1;
      return sequence;
    },
    isCurrent(request: number) {
      return request === sequence;
    },
  };
}
