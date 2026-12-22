import type { LocationQuery, LocationQueryRaw } from 'vue-router';
import { DAY_MS, localDate, dateRangeError, maxBack } from '../src/report-dates';
import type { Breakdown, Period, SiteActivity } from '../src/types';

const PERIODS: Period[] = ['24h', '7d', '30d', '90d', '12mo', 'all', 'custom'];
export const BREAKDOWN_FILTER_KEYS = [
  'page',
  'utm_source',
  'utm_medium',
  'utm_campaign',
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

  if (query.back !== undefined) {
    const step = queryString(query, 'back');
    const now = new Date();
    if (
      !step ||
      !/^[1-9]\d{0,4}$/.test(step) ||
      Number(step) > maxBack(normalizedPeriod(query), now, -now.getTimezoneOffset())
    ) {
      return { path, query: patchQuery(query, { back: null }) };
    }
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

function addFilters(params: URLSearchParams, query: DashboardQuery | LocationQuery) {
  for (const key of BREAKDOWN_FILTER_KEYS) {
    const value = queryString(query, key);
    if (value) {
      params.set(key, value);
    }
  }
}

export function elapsedLabel(milliseconds: number): string {
  const minutes = Math.max(0, Math.floor(milliseconds / 60_000));
  if (minutes < 1) {
    return 'just now';
  }

  if (minutes < 60) {
    return `${minutes}m ago`;
  }

  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}

const SILENT_MS = 48 * 60 * 60 * 1000;

/** Without an entry the views are unknown, which is not the same as a site without views. */
export function siteViews(seen: SiteActivity | undefined, now: number) {
  if (!seen) {
    return { lastView: null, views24h: null, label: '—', silent: false };
  }

  if (!seen.last_view) {
    return { lastView: null, views24h: 0, label: 'No views yet', silent: false };
  }

  const lastView = Date.parse(seen.last_view.replace(' ', 'T') + 'Z');
  return {
    lastView,
    views24h: seen.views_24h,
    label: elapsedLabel(now - lastView),
    silent: now - lastView > SILENT_MS,
  };
}

export function buildLiveUrl(query: DashboardQuery | LocationQuery): string {
  const params = new URLSearchParams({ site: queryString(query, 'site') ?? '' });
  addFilters(params, query);
  return `/dashboard/api/live?${params.toString()}`;
}

function reportParams(query: DashboardQuery | LocationQuery): URLSearchParams {
  const params = new URLSearchParams();
  const period = normalizedPeriod(query);
  params.set('site', queryString(query, 'site') ?? '');
  params.set('period', period);
  const back = queryString(query, 'back');
  if (back) {
    params.set('back', back);
  }

  if (period === 'custom') {
    params.set('from', queryString(query, 'from') ?? '');
    params.set('to', queryString(query, 'to') ?? '');
  }

  addFilters(params, query);

  return params;
}

export function buildBreakdownUrl(query: DashboardQuery | LocationQuery, tzOffset: number, asOf?: string): string {
  const params = reportParams(query);
  if (asOf) {
    params.set('asOf', asOf);
  }

  params.set('tz', String(tzOffset));
  return `/dashboard/api/breakdown?${params.toString()}`;
}

export function breakdownRequestKey(query: DashboardQuery | LocationQuery): string {
  return reportParams(query).toString();
}

export function stepPeriod(
  data: Pick<Breakdown, 'period' | 'tz_offset' | 'range'>,
  query: DashboardQuery | LocationQuery,
  direction: 1 | -1,
  now: Date,
): Record<string, string | null> | null {
  const { period, tz_offset: offset } = data;
  if (period === 'all') {
    return null;
  }

  if (period === 'custom') {
    const from = Date.parse(queryString(query, 'from') ?? '');
    const to = Date.parse(queryString(query, 'to') ?? '');
    const step = (to - from + DAY_MS) * direction;
    if (!Number.isFinite(step)) {
      return null;
    }

    const dates = { from: localDate(new Date(from + step), 0), to: localDate(new Date(to + step), 0) };
    return dateRangeError(dates, localDate(now, offset)) ? null : { ...dates, back: null };
  }

  const back = Number(queryString(query, 'back') || 0) - direction;
  return !Number.isInteger(back) || back < 0 || back > maxBack(period, now, offset)
    ? null
    : { back: back ? String(back) : null };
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
