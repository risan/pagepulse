import type { ReportDates } from './report-dates';
import type { BreakdownFilters, Period } from './types';

// Bump when the breakdown JSON changes shape, so a deploy never serves an old cached shape.
export const BREAKDOWN_CACHE_VERSION = 'v14';

/**
 * A synthetic GET key under /dashboard, so it can only ever be reached through the Access gate.
 */
export function breakdownCacheKey(
  origin: string,
  site: string,
  period: Period,
  page: string | null,
  tzOffsetMinutes: number = 0,
  filters: BreakdownFilters = {},
  dates?: ReportDates,
  back = 0,
): Request {
  const query = new URLSearchParams({
    site,
    period,
    back: String(back),
    page: page ?? '',
    tz: String(tzOffsetMinutes),
    utm_source: filters.utm_source ?? '',
    utm_medium: filters.utm_medium ?? '',
    utm_campaign: filters.utm_campaign ?? '',
    channel: filters.channel ?? '',
    referrer: filters.referrer ?? '',
    device: filters.device ?? '',
    browser: filters.browser ?? '',
    os: filters.os ?? '',
    country: filters.country ?? '',
    city: filters.city ?? '',
    excludePage: filters.excludePage ?? '',
    excludeChannel: filters.excludeChannel ?? '',
    excludeReferrer: filters.excludeReferrer ?? '',
    excludeDevice: filters.excludeDevice ?? '',
    excludeBrowser: filters.excludeBrowser ?? '',
    excludeOs: filters.excludeOs ?? '',
    excludeCountry: filters.excludeCountry ?? '',
    excludeCity: filters.excludeCity ?? '',
  });
  if (dates) {
    query.set('from', dates.from);
    query.set('to', dates.to);
  }

  return new Request(`${origin}/dashboard/api/breakdown/cache/${BREAKDOWN_CACHE_VERSION}?${query.toString()}`);
}
