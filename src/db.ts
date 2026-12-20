import type { AnalyticsBreakdown, Site, SourceGroup } from './types';
import { randomHex } from './utils';

/**
 * Period to SQLite datetime offset mapping
 */
const PERIOD_INTERVALS: Record<string, string> = {
  '1d': '-1 day',
  '7d': '-7 days',
  '30d': '-30 days',
  '90d': '-90 days',
};

export async function getRegisteredSites(db: D1Database): Promise<Site[]> {
  const { results } = await db
    .prepare('SELECT id, name, domain, created_at FROM sites ORDER BY domain ASC')
    .all<Site>();
  return results;
}

/**
 * Returns null when the id or the domain is already taken.
 */
export async function insertSite(db: D1Database, domain: string, name: string): Promise<Site | null> {
  const existing = await findSite(db, domain);
  if (existing) {
    return null;
  }

  return await db
    .prepare(
      `INSERT OR IGNORE INTO sites (id, name, domain, created_at) VALUES (?1, ?2, ?1, datetime('now'))
      RETURNING id, name, domain, created_at`
    )
    .bind(domain, name)
    .first<Site>();
}

export async function findSite(db: D1Database, site: string): Promise<Site | null> {
  return await db
    .prepare('SELECT id, name, domain, created_at FROM sites WHERE id = ?1 OR domain = ?1 LIMIT 1')
    .bind(site)
    .first<Site>();
}

export async function getPageStats(db: D1Database, site: string, slug: string): Promise<{ views: number; likes: number }> {
  const row = await db
    .prepare('SELECT views, likes FROM page_stats WHERE site = ?1 AND slug = ?2')
    .bind(site, slug)
    .first<{ views: number; likes: number }>();
  return row ?? { views: 0, likes: 0 };
}

export async function getBatchPageStats(
  db: D1Database,
  site: string,
  slugs: string[]
): Promise<Record<string, { views: number; likes: number }>> {
  if (slugs.length === 0) {
    return {};
  }

  const placeholders = slugs.map((_, i) => `?${i + 2}`).join(',');
  const query = `SELECT slug, views, likes FROM page_stats WHERE site = ?1 AND slug IN (${placeholders})`;
  const { results } = await db
    .prepare(query)
    .bind(site, ...slugs)
    .all<{ slug: string; views: number; likes: number }>();

  const map: Record<string, { views: number; likes: number }> = {};
  for (const r of results) {
    map[r.slug] = { views: r.views, likes: r.likes };
  }

  return map;
}

/**
 * Reads (or creates) the salt for a UTC day and deletes older salts, so hashes from
 * earlier days can no longer be linked to anyone.
 */
export async function loadDailySalt(db: D1Database, day: string): Promise<string> {
  const results = await db.batch([
    db.prepare('INSERT OR IGNORE INTO salts (day, salt) VALUES (?1, ?2)').bind(day, randomHex(16)),
    db.prepare('SELECT salt FROM salts WHERE day = ?1').bind(day),
    db.prepare('DELETE FROM salts WHERE day < ?1').bind(day),
  ]);

  const row = results[1].results[0] as { salt: string } | undefined;
  if (!row) {
    throw new Error(`No salt stored for ${day}`);
  }

  return row.salt;
}

let saltCache: { day: string; salt: string } | null = null;

export async function getDailySalt(db: D1Database, day: string): Promise<string> {
  if (saltCache && saltCache.day === day) {
    return saltCache.salt;
  }

  const salt = await loadDailySalt(db, day);
  saltCache = { day, salt };
  return salt;
}

export interface EventContext {
  site: string;
  slug: string;
  path: string;
  visitorHash: string;
  country: string | null;
  city: string | null;
  region: string | null;
  timezone: string | null;
  colo: string | null;
  browser: string;
  os: string;
  device: string;
}

export interface ViewParams extends EventContext {
  referrer: string;
  sourceGroup: SourceGroup;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
}

export async function recordViewEvent(
  db: D1Database,
  params: ViewParams
): Promise<{ id: number; views: number; likes: number }> {
  // The hash changes every day, so a match here means "already viewed this page today".
  const seen = await db
    .prepare("SELECT 1 FROM events WHERE visitor_hash = ?1 AND slug = ?2 AND type = 'view' LIMIT 1")
    .bind(params.visitorHash, params.slug)
    .first();
  const increment = seen ? 0 : 1;

  const [inserted, stats] = await db.batch([
    db
      .prepare(
        `INSERT INTO events (
          site, type, slug, path, referrer, source_group, country, city, region, timezone, colo,
          browser, os, device, visitor_hash, utm_source, utm_medium, utm_campaign, created_at
        ) VALUES (?1, 'view', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, datetime('now'))
        RETURNING id`
      )
      .bind(
        params.site,
        params.slug,
        params.path,
        params.referrer,
        params.sourceGroup,
        params.country,
        params.city,
        params.region,
        params.timezone,
        params.colo,
        params.browser,
        params.os,
        params.device,
        params.visitorHash,
        params.utmSource,
        params.utmMedium,
        params.utmCampaign
      ),
    db
      .prepare(
        `INSERT INTO page_stats (site, slug, views, likes, updated_at)
        VALUES (?1, ?2, ?3, 0, datetime('now'))
        ON CONFLICT(site, slug) DO UPDATE SET views = views + ?3, updated_at = datetime('now')
        RETURNING views, likes`
      )
      .bind(params.site, params.slug, increment),
  ]);

  const { id } = inserted.results[0] as { id: number };
  const { views, likes } = stats.results[0] as { views: number; likes: number };
  return { id, views, likes };
}

export async function recordLikeEvent(
  db: D1Database,
  params: EventContext & { count: number }
): Promise<{ views: number; likes: number }> {
  const [, stats] = await db.batch([
    db
      .prepare(
        `INSERT INTO events (
          site, type, slug, path, referrer, source_group, country, city, region, timezone, colo,
          browser, os, device, visitor_hash, value, created_at
        ) VALUES (?1, 'like', ?2, ?3, 'direct', 'direct', ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, datetime('now'))`
      )
      .bind(
        params.site,
        params.slug,
        params.path,
        params.country,
        params.city,
        params.region,
        params.timezone,
        params.colo,
        params.browser,
        params.os,
        params.device,
        params.visitorHash,
        params.count
      ),
    db
      .prepare(
        `INSERT INTO page_stats (site, slug, views, likes, updated_at)
        VALUES (?1, ?2, 0, ?3, datetime('now'))
        ON CONFLICT(site, slug) DO UPDATE SET likes = likes + ?3, updated_at = datetime('now')
        RETURNING views, likes`
      )
      .bind(params.site, params.slug, params.count),
  ]);

  return stats.results[0] as { views: number; likes: number };
}

export async function recordEngagement(
  db: D1Database,
  params: { site: string; id: number; visitorHash: string; engagedMs: number }
): Promise<void> {
  await db
    .prepare(
      `UPDATE events SET engaged_ms = MAX(COALESCE(engaged_ms, 0), ?1)
      WHERE id = ?2 AND site = ?3 AND visitor_hash = ?4 AND type = 'view'`
    )
    .bind(params.engagedMs, params.id, params.site, params.visitorHash)
    .run();
}

export async function getAnalyticsBreakdown(
  db: D1Database,
  site: string,
  period: string = '7d'
): Promise<AnalyticsBreakdown> {
  const interval = PERIOD_INTERVALS[period] || '-7 days';

  // 1. Totals
  const totals = await db
    .prepare(`
      SELECT
        COUNT(CASE WHEN type = 'view' THEN 1 END) as total_views,
        COUNT(CASE WHEN type = 'like' THEN 1 END) as total_likes,
        COUNT(DISTINCT slug) as unique_pages
      FROM events
      WHERE site = ?1 AND created_at >= datetime('now', ?2)
    `)
    .bind(site, interval)
    .first<{ total_views: number; total_likes: number; unique_pages: number }>();

  // 2. Top pages
  const { results: topPages } = await db
    .prepare(`
      SELECT
        MAX(path) as path,
        slug,
        COUNT(CASE WHEN type = 'view' THEN 1 END) as views,
        COUNT(CASE WHEN type = 'like' THEN 1 END) as likes
      FROM events
      WHERE site = ?1 AND created_at >= datetime('now', ?2)
      GROUP BY slug
      ORDER BY views DESC
      LIMIT 10
    `)
    .bind(site, interval)
    .all<{ path: string; slug: string; views: number; likes: number }>();

  // 3. Top referrers
  const { results: topReferrers } = await db
    .prepare(`
      SELECT
        referrer,
        source_group,
        COUNT(*) as count
      FROM events
      WHERE site = ?1 AND type = 'view' AND created_at >= datetime('now', ?2)
      GROUP BY referrer, source_group
      ORDER BY count DESC
      LIMIT 10
    `)
    .bind(site, interval)
    .all<{ referrer: string; source_group: string; count: number }>();

  // 4. Top countries
  const { results: topCountries } = await db
    .prepare(`
      SELECT
        COALESCE(country, 'Unknown') as country,
        COUNT(*) as count
      FROM events
      WHERE site = ?1 AND type = 'view' AND created_at >= datetime('now', ?2)
      GROUP BY country
      ORDER BY count DESC
      LIMIT 10
    `)
    .bind(site, interval)
    .all<{ country: string; count: number }>();

  // 5. Top cities
  const { results: topCities } = await db
    .prepare(`
      SELECT
        COALESCE(city, 'Unknown') as city,
        COALESCE(country, 'Unknown') as country,
        COUNT(*) as count
      FROM events
      WHERE site = ?1 AND type = 'view' AND created_at >= datetime('now', ?2) AND city IS NOT NULL
      GROUP BY city, country
      ORDER BY count DESC
      LIMIT 10
    `)
    .bind(site, interval)
    .all<{ city: string; country: string; count: number }>();

  // 6. Browsers
  const { results: browsers } = await db
    .prepare(`
      SELECT browser, COUNT(*) as count
      FROM events
      WHERE site = ?1 AND type = 'view' AND created_at >= datetime('now', ?2)
      GROUP BY browser
      ORDER BY count DESC
      LIMIT 6
    `)
    .bind(site, interval)
    .all<{ browser: string; count: number }>();

  // 7. Operating systems
  const { results: osResults } = await db
    .prepare(`
      SELECT os, COUNT(*) as count
      FROM events
      WHERE site = ?1 AND type = 'view' AND created_at >= datetime('now', ?2)
      GROUP BY os
      ORDER BY count DESC
      LIMIT 6
    `)
    .bind(site, interval)
    .all<{ os: string; count: number }>();

  // 8. Devices
  const { results: devices } = await db
    .prepare(`
      SELECT device, COUNT(*) as count
      FROM events
      WHERE site = ?1 AND type = 'view' AND created_at >= datetime('now', ?2)
      GROUP BY device
      ORDER BY count DESC
    `)
    .bind(site, interval)
    .all<{ device: string; count: number }>();

  // 9. Time series
  const bucketFormat = period === '1d' ? '%Y-%m-%d %H:00' : '%Y-%m-%d';
  const { results: timeSeries } = await db
    .prepare(`
      SELECT
        strftime(?3, created_at) as bucket,
        COUNT(CASE WHEN type = 'view' THEN 1 END) as views,
        COUNT(CASE WHEN type = 'like' THEN 1 END) as likes
      FROM events
      WHERE site = ?1 AND created_at >= datetime('now', ?2)
      GROUP BY bucket
      ORDER BY bucket ASC
    `)
    .bind(site, interval, bucketFormat)
    .all<{ bucket: string; views: number; likes: number }>();

  return {
    site,
    period,
    total_views: totals?.total_views ?? 0,
    total_likes: totals?.total_likes ?? 0,
    unique_pages: totals?.unique_pages ?? 0,
    top_pages: topPages,
    top_referrers: topReferrers,
    top_countries: topCountries,
    top_cities: topCities,
    browsers,
    operating_systems: osResults,
    devices,
    time_series: timeSeries,
  };
}
