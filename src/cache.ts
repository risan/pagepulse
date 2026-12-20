import type { Period } from './types';

// Bump when the breakdown JSON changes shape, so a deploy never serves an old cached shape.
export const BREAKDOWN_CACHE_VERSION = 'v4';

/**
 * A synthetic GET key under /dashboard, so it can only ever be reached through the Access gate.
 */
export function breakdownCacheKey(
  origin: string,
  site: string,
  period: Period,
  page: string | null,
  tzOffsetMinutes: number = 0
): Request {
  const query = new URLSearchParams({ site, period, page: page ?? '', tz: String(tzOffsetMinutes) });
  return new Request(`${origin}/dashboard/api/breakdown/cache/${BREAKDOWN_CACHE_VERSION}?${query.toString()}`);
}
