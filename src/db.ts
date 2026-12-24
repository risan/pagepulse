import schema from '../schema.sql';
import { ALL_SITES } from './all-sites';
import { DAY_MS, type ReportDates } from './report-dates';
import type {
  Breakdown,
  BreakdownFilters,
  BucketDetails,
  Granularity,
  PageBreakdown,
  QualityGroup,
  SourceQuality,
  Period,
  SeriesPoint,
  Site,
  SiteActivity,
  SourceGroup,
  Totals,
  TopPage,
  TopSource,
} from './types';
import { buildInsights, PAGE_LIST_LIMIT, type PreviousPage } from './insights';
import {
  CHANNEL_LABELS,
  knownReferrerGroupMatchers,
  nextSecond,
  periodWindow,
  type PeriodWindow,
  randomHex,
  referrerHostMatcher,
  referrerName,
  sqlDateTime,
} from './utils';

const SITE_COLUMNS = 'id, name, domain, created_at, popular, public_stats';

async function isEmpty(db: D1Database): Promise<boolean> {
  const used = await db
    .prepare("SELECT 1 FROM sqlite_master WHERE name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' LIMIT 1")
    .first();
  return !used;
}

/**
 * Creates the tables of a new install. A database that already holds a table is left alone: it belongs to
 * something else, or it is damaged. Every statement skips what exists, so two requests at the same time
 * do no harm.
 */
export async function createTablesIfNew(db: D1Database): Promise<void> {
  if (!(await isEmpty(db))) {
    return;
  }

  const statements = schema
    .replace(/^\s*--.*$/gm, '')
    .split(';')
    .filter((statement) => statement.trim() !== '');
  await db.batch(statements.map((statement) => db.prepare(statement)));
}

export async function getRegisteredSites(db: D1Database): Promise<Site[]> {
  const { results } = await db
    .prepare(`SELECT ${SITE_COLUMNS} FROM sites WHERE removed_at IS NULL ORDER BY domain ASC`)
    .all<Site>();
  return results;
}

/**
 * Adds a site, or brings back a removed one with its old id, so its reports and counters return.
 * Returns null when the domain is already taken. Each statement checks that itself, so two requests
 * at the same time cannot leave two rows for one domain.
 */
export async function insertSite(db: D1Database, domain: string, name: string): Promise<Site | null> {
  // A row added by hand can hold the domain with "www." or capitals.
  const sameDomain = "lower(domain) IN (?1, 'www.' || ?1)";
  const restored = await db
    .prepare(
      `UPDATE sites SET removed_at = NULL, popular = 0, public_stats = 0, name = CASE WHEN ?2 = '' THEN name ELSE ?2 END
      WHERE id = (SELECT id FROM sites WHERE ${sameDomain} AND removed_at IS NOT NULL ORDER BY created_at LIMIT 1)
        AND NOT EXISTS (SELECT 1 FROM sites WHERE ${sameDomain} AND removed_at IS NULL)
      RETURNING ${SITE_COLUMNS}`,
    )
    .bind(domain, name)
    .first<Site>();
  if (restored) {
    return restored;
  }

  return await db
    .prepare(
      `INSERT INTO sites (id, name, domain, created_at)
      SELECT ?1, ?2, ?1, datetime('now')
      WHERE NOT EXISTS (SELECT 1 FROM sites WHERE id = ?1 OR ${sameDomain})
      RETURNING ${SITE_COLUMNS}`,
    )
    .bind(domain, name || domain)
    .first<Site>();
}

export async function findSite(db: D1Database, site: string): Promise<Site | null> {
  try {
    return await db
      .prepare(`SELECT ${SITE_COLUMNS} FROM sites WHERE (id = ?1 OR domain = ?1) AND removed_at IS NULL
        ORDER BY id = ?1 DESC LIMIT 1`)
      .bind(site)
      .first<Site>();
  } catch (err) {
    // A new install has no tables, so no sites, until the owner opens the dashboard.
    if (await isEmpty(db)) {
      return null;
    }

    throw err;
  }
}

/** Null leaves a value as it is, so an old dashboard tab cannot bring back a setting it did not change. */
export async function updateSite(
  db: D1Database,
  id: string,
  changes: { name: string | null; popular: boolean | null; publicStats: boolean | null },
): Promise<Site | null> {
  const flag = (value: boolean | null) => (value === null ? null : Number(value));
  return await db
    .prepare(
      `UPDATE sites SET name = COALESCE(?2, name), popular = COALESCE(?3, popular),
        public_stats = COALESCE(?4, public_stats)
      WHERE id = ?1 AND removed_at IS NULL RETURNING ${SITE_COLUMNS}`,
    )
    .bind(id, changes.name, flag(changes.popular), flag(changes.publicStats))
    .first<Site>();
}

/** Only marks the site: every lookup skips it, so collecting stops and the data stays. */
export async function removeSite(db: D1Database, id: string): Promise<void> {
  await db
    .prepare(
      `UPDATE sites SET removed_at = datetime('now'), popular = 0, public_stats = 0
      WHERE id = ?1 AND removed_at IS NULL`,
    )
    .bind(id)
    .run();
}

export async function getSiteActivity(db: D1Database, now: Date = new Date()): Promise<SiteActivity[]> {
  const { results } = await db
    .prepare(
      `SELECT id,
        (SELECT created_at FROM events
          WHERE site = sites.id AND type = 'view' AND created_at < ?1
          ORDER BY created_at DESC LIMIT 1) AS last_view,
        (SELECT COUNT(*) FROM events
          WHERE site = sites.id AND type = 'view' AND created_at >= ?2 AND created_at < ?1) AS views_24h
      FROM sites WHERE removed_at IS NULL`,
    )
    .bind(sqlDateTime(nextSecond(now)), sqlDateTime(new Date(now.getTime() - DAY_MS)))
    .all<SiteActivity>();
  return results;
}

// Page ids hold only ASCII below DEL, so each range is an exact prefix that the index can use.
export const POPULAR_PAGES_SQL = `
  SELECT slug, views, likes FROM page_stats
  WHERE site = ?1 AND (
    (slug >= ?2 AND slug < ?2 || char(127)) OR (slug >= '/' || ?2 AND slug < '/' || ?2 || char(127))
  )
  ORDER BY views DESC, likes DESC, slug ASC LIMIT ?3`;

/** `prefix` has no leading slash; one in a stored page id is ignored. */
export async function getPopularPages(
  db: D1Database,
  site: string,
  prefix: string,
  limit: number,
): Promise<{ slug: string; views: number; likes: number }[]> {
  const { results } = await db
    .prepare(POPULAR_PAGES_SQL)
    .bind(site, prefix, limit)
    .all<{ slug: string; views: number; likes: number }>();
  return results;
}

export async function getPageStats(
  db: D1Database,
  site: string,
  slug: string,
): Promise<{ views: number; likes: number }> {
  const row = await db
    .prepare('SELECT views, likes FROM page_stats WHERE site = ?1 AND slug = ?2')
    .bind(site, slug)
    .first<{ views: number; likes: number }>();
  return row ?? { views: 0, likes: 0 };
}

export async function getBatchPageStats(
  db: D1Database,
  site: string,
  slugs: string[],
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

/**
 * Stores every view, but the public counter gets only the visitor's first one of the day: the hash
 * changes every UTC day. The batch is one transaction, so of two views at the same moment only one
 * is the first. The counter goes first: once the event is stored, the visitor was here.
 */
export async function recordViewEvent(
  db: D1Database,
  params: ViewParams,
): Promise<{ id: number; views: number; likes: number }> {
  const [stats, inserted] = await db.batch([
    db
      .prepare(
        `INSERT INTO page_stats (site, slug, views, likes, updated_at)
        VALUES (?1, ?2, NOT EXISTS (
          SELECT 1 FROM events WHERE visitor_hash = ?3 AND slug = ?2 AND type = 'view'
        ), 0, datetime('now'))
        ON CONFLICT(site, slug) DO UPDATE SET views = views + excluded.views, updated_at = excluded.updated_at
        RETURNING views, likes`,
      )
      .bind(params.site, params.slug, params.visitorHash),
    db
      .prepare(
        `INSERT INTO events (
          site, type, slug, path, referrer, source_group, country, city,
          browser, os, device, visitor_hash, utm_source, utm_medium, utm_campaign, created_at
        ) VALUES (?1, 'view', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, datetime('now'))
        RETURNING id`,
      )
      .bind(
        params.site,
        params.slug,
        params.path,
        params.referrer,
        params.sourceGroup,
        params.country,
        params.city,
        params.browser,
        params.os,
        params.device,
        params.visitorHash,
        params.utmSource,
        params.utmMedium,
        params.utmCampaign,
      ),
  ]);

  const { id } = inserted.results[0] as { id: number };
  const { views, likes } = stats.results[0] as { views: number; likes: number };
  return { id, views, likes };
}

export const MAX_DAILY_LIKES = 10;

/**
 * Adds at most what is left of the visitor's daily likes for this page. The batch is one
 * transaction, so parallel requests cannot both use the same likes. The counter goes first: once the
 * event is stored, less is left.
 */
export async function recordLikeEvent(
  db: D1Database,
  params: EventContext & { count: number },
): Promise<{ views: number; likes: number }> {
  // The visitor hash changes every UTC day, and with it the daily likes.
  const allowed = `MAX(0, MIN(?4, ${MAX_DAILY_LIKES} - (
    SELECT COALESCE(SUM(value), 0) FROM events
    WHERE visitor_hash = ?3 AND slug = ?2 AND site = ?1 AND type = 'like'
  )))`;
  const [stats] = await db.batch([
    db
      .prepare(
        `INSERT INTO page_stats (site, slug, views, likes, updated_at)
        VALUES (?1, ?2, 0, ${allowed}, datetime('now'))
        ON CONFLICT(site, slug) DO UPDATE SET likes = likes + excluded.likes, updated_at = excluded.updated_at
        RETURNING views, likes`,
      )
      .bind(params.site, params.slug, params.visitorHash, params.count),
    db
      .prepare(
        `INSERT INTO events (
          site, type, slug, path, referrer, source_group, country, city,
          browser, os, device, visitor_hash, value, created_at
        )
        SELECT ?1, 'like', ?2, ?5, 'direct', 'direct', ?6, ?7, ?8, ?9, ?10, ?3, allowed, datetime('now')
        FROM (SELECT ${allowed} AS allowed) WHERE allowed > 0`,
      )
      .bind(
        params.site,
        params.slug,
        params.visitorHash,
        params.count,
        params.path,
        params.country,
        params.city,
        params.browser,
        params.os,
        params.device,
      ),
  ]);

  return stats.results[0] as { views: number; likes: number };
}

/**
 * `path` is the missing page. `referrer` is the website that linked there, or the page when the link
 * is on the site itself. The slug is fixed: a missing page has no counter, and its path can clean to
 * nothing.
 */
export async function recordMissingPage(
  db: D1Database,
  site: string,
  path: string,
  linkedFrom: string,
  sourceGroup: SourceGroup,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO events (site, type, slug, path, referrer, source_group)
      VALUES (?1, 'missing', 'missing', ?2, ?3, ?4)`,
    )
    .bind(site, path, linkedFrom, sourceGroup)
    .run();
}

// Outbound events use path for the destination. Keep only the originating slug
// and report dimensions, without copying visitor hashes or touching counters.
export async function recordOutbound(
  db: D1Database,
  view: { site: string; id: number; visitorHash: string },
  destination: string,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO events (site, type, slug, path, referrer, source_group, country, city, browser, os, device)
      SELECT site, 'outbound', slug, ?1, referrer, source_group, country, city, browser, os, device
      FROM events WHERE id = ?2 AND site = ?3 AND visitor_hash = ?4 AND type = 'view'`,
    )
    .bind(destination, view.id, view.site, view.visitorHash)
    .run();
}

// Unlike outbound clicks, these keep the visitor hash and the campaign tags of the view: the owner needs
// to know how many people clicked, and which campaign brought them. They also keep its time, so a click
// and its visitor are always in the same report.
export async function recordClick(
  db: D1Database,
  view: { site: string; id: number; visitorHash: string },
  name: string,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO events (site, type, slug, path, referrer, source_group, country, city, browser, os, device,
        visitor_hash, utm_source, utm_medium, utm_campaign, created_at)
      SELECT site, 'click', slug, ?1, referrer, source_group, country, city, browser, os, device,
        visitor_hash, utm_source, utm_medium, utm_campaign, created_at
      FROM events WHERE id = ?2 AND site = ?3 AND visitor_hash = ?4 AND type = 'view'`,
    )
    .bind(name, view.id, view.site, view.visitorHash)
    .run();
}

export async function recordEngagement(
  db: D1Database,
  params: { site: string; id: number; visitorHash: string; engagedMs: number; scrollDepth?: number | null },
): Promise<void> {
  await db
    .prepare(
      `UPDATE events
      SET
        engaged_ms = MAX(COALESCE(engaged_ms, 0), ?1),
        scroll_depth = CASE
          WHEN ?2 IS NULL THEN scroll_depth
          ELSE MAX(COALESCE(scroll_depth, 0), ?2)
        END
      WHERE id = ?3 AND site = ?4 AND visitor_hash = ?5 AND type = 'view'`,
    )
    .bind(params.engagedMs, params.scrollDepth ?? null, params.id, params.site, params.visitorHash)
    .run();
}

const SQL_BUCKET_FORMATS: Record<Granularity, string> = {
  hour: '%Y-%m-%d %H:00',
  day: '%Y-%m-%d',
  month: '%Y-%m',
};

const ENGAGEMENT_BINS: { label: string; min_seconds: number; max_seconds: number | null }[] = [
  { label: 'Under 10s', min_seconds: 0, max_seconds: 10 },
  { label: '10–30s', min_seconds: 10, max_seconds: 30 },
  { label: '30s–1m', min_seconds: 30, max_seconds: 60 },
  { label: '1–3m', min_seconds: 60, max_seconds: 180 },
  { label: '3–10m', min_seconds: 180, max_seconds: 600 },
  { label: '10m+', min_seconds: 600, max_seconds: null },
];

const SCROLL_BINS: { label: string; min_depth: number; max_depth: number | null }[] = [
  { label: 'Under 25%', min_depth: 0, max_depth: 25 },
  { label: '25–50%', min_depth: 25, max_depth: 50 },
  { label: '50–75%', min_depth: 50, max_depth: 75 },
  { label: '75–100%', min_depth: 75, max_depth: null },
];

const LIVE_WINDOW_MS = 5 * 60 * 1000;

interface TotalsRow {
  visitors: number;
  views: number;
  hashed_views: number;
  external_views: number;
  likes: number;
  avg_engaged_ms: number | null;
  avg_scroll_depth: number | null;
  pages: number;
}

interface BounceRow {
  visitors: number;
  bounced: number;
}

function seconds(ms: number | null): number | null {
  return ms === null ? null : ms / 1000;
}

interface SeriesRow {
  bucket: string;
  views: number;
  visitors: number;
  hashed_views: number;
  likes: number;
  avg_engaged_ms: number | null;
}

interface SeriesBounceRow extends BounceRow {
  bucket: string;
}

interface SeriesSourceRow {
  bucket: string;
  referrer: string | null;
  source_group: SourceGroup;
  views: number;
}

interface SeriesTopPageRow extends TopPage {
  bucket: string;
}

interface SqlFilter {
  sql: string;
  params: (string | number)[];
}

const NORMALIZED_REFERRER_SQL =
  "lower(CASE WHEN lower(COALESCE(referrer, 'other')) LIKE 'www.%' THEN substr(referrer, 5) ELSE COALESCE(referrer, 'other') END)";

/**
 * Rows keep the channel they were stored with, but the rules have changed since: version 1 matched
 * parts of names (it stored chatgpt.com as social), and new sources were added later. So reports
 * give every known website its present channel. Direct, internal and campaign rows keep theirs.
 */
function correctedChannelSql(): string {
  const matches = ({ exact, domains }: { exact: string[]; domains: string[] }) =>
    [
      ...exact.map((host) => `referrer = '${host}'`),
      ...domains.map((domain) => `'.' || referrer LIKE '%.${domain}'`),
    ].join(' OR ');

  const known = knownReferrerGroupMatchers().filter(({ matcher }) => matcher.exact.length + matcher.domains.length > 0);
  const channels = known.map(({ group, matcher }) => `WHEN ${matches(matcher)} THEN '${group}'`).join(' ');
  const assistants = known
    .filter(({ group }) => group === 'ai')
    .map(({ matcher }) => matches(matcher))
    .join(' OR ');

  // Every label of a real host name has characters and does not start or end with a hyphen.
  const dotted = "('.' || referrer || '.')";

  // Assistants tag links with their own host, and a tagged view without a referrer stores the tag as
  // its referrer. Such views were once campaigns. Their outbound clicks have no utm_source.
  return `CASE
    WHEN source_group IN ('other', 'search', 'social') THEN CASE ${channels} ELSE source_group END
    WHEN source_group = 'campaign' AND COALESCE(utm_source, referrer) = referrer
      AND referrer NOT GLOB '*[^a-z0-9.-]*' AND ${dotted} NOT LIKE '%..%' AND ${dotted} NOT LIKE '%.-%'
      AND ${dotted} NOT LIKE '%-.%' AND (${assistants}) THEN 'ai'
    ELSE source_group
  END`;
}

export const EFFECTIVE_SOURCE_GROUP_SQL = correctedChannelSql();

function referrerPredicate(name: string, firstParameter: number): {
  sql: string;
  params: (string | number)[];
  nextParameter: number;
} {
  const matcher = referrerHostMatcher(name);
  const matches: string[] = [];
  const params: (string | number)[] = [];
  let parameter = firstParameter;

  if (matcher) {
    const host = NORMALIZED_REFERRER_SQL;

    for (const exact of matcher.exact) {
      matches.push(`${host} = ?${parameter}`);
      params.push(exact);
      parameter += 1;
    }

    for (const domain of matcher.domains) {
      matches.push(`(${host} = ?${parameter} OR ${host} LIKE ?${parameter + 1})`);
      params.push(domain, `%.${domain}`);
      parameter += 2;
    }

    for (const prefix of matcher.prefixes) {
      matches.push(`(${host} = ?${parameter} OR ${host} LIKE ?${parameter + 1})`);
      params.push(prefix, `${prefix}.%`);
      parameter += 2;
    }

    for (const root of matcher.countryRoots) {
      const suffixStart = root.length + 2;
      matches.push(
        `(${host} LIKE ?${parameter} AND length(substr(${host}, ${suffixStart})) BETWEEN 2 AND 8 AND substr(${host}, ${suffixStart}) NOT GLOB '*[^a-z.]*')`,
      );
      params.push(`${root}.%`);
      parameter += 1;
    }
  } else {
    matches.push(`COALESCE(referrer, 'other') = ?${parameter}`);
    params.push(name);
    parameter += 1;
  }

  return {
    sql: matches.length > 0 ? `(${matches.join(' OR ')})` : '0',
    params,
    nextParameter: parameter,
  };
}

function breakdownFilter(filters: BreakdownFilters, firstParameter: number): SqlFilter {
  const clauses: string[] = [];
  const params: (string | number)[] = [];
  let parameter = firstParameter;

  if (filters.channel) {
    clauses.push(`${EFFECTIVE_SOURCE_GROUP_SQL} = ?${parameter}`);
    params.push(filters.channel);
    parameter += 1;
  }

  if (filters.referrer) {
    const predicate = referrerPredicate(filters.referrer, parameter);
    clauses.push(predicate.sql);
    params.push(...predicate.params);
    parameter = predicate.nextParameter;
  }

  const dimensions: [string, string | null | undefined][] = [
    ['utm_source', filters.utm_source],
    ['utm_medium', filters.utm_medium],
    ['utm_campaign', filters.utm_campaign],
    ["COALESCE(device, 'Unknown')", filters.device],
    ["COALESCE(browser, 'Unknown')", filters.browser],
    ["COALESCE(os, 'Unknown')", filters.os],
    ["COALESCE(country, 'Unknown')", filters.country],
  ];
  for (const [expression, value] of dimensions) {
    if (value) {
      clauses.push(`${expression} = ?${parameter}`);
      params.push(value);
      parameter += 1;
    }
  }

  if (filters.city) {
    const colon = filters.city.indexOf(':');
    if (colon > 0 && colon < filters.city.length - 1) {
      clauses.push(
        `COALESCE(country, 'Unknown') = ?${parameter} AND COALESCE(city, 'Unknown') = ?${parameter + 1}`,
      );
      params.push(filters.city.slice(0, colon), filters.city.slice(colon + 1));
      parameter += 2;
    }
  }

  if (filters.excludePage) {
    clauses.push(`slug <> ?${parameter}`);
    params.push(filters.excludePage);
    parameter += 1;
  }

  if (filters.excludeChannel) {
    clauses.push(`NOT (${EFFECTIVE_SOURCE_GROUP_SQL} = ?${parameter})`);
    params.push(filters.excludeChannel);
    parameter += 1;
  }

  if (filters.excludeReferrer) {
    const colon = filters.excludeReferrer.indexOf(':');
    if (colon > 0 && colon < filters.excludeReferrer.length - 1) {
      const channel = filters.excludeReferrer.slice(0, colon);
      const name = filters.excludeReferrer.slice(colon + 1);
      const predicate = referrerPredicate(name, parameter + 1);
      clauses.push(`NOT (${EFFECTIVE_SOURCE_GROUP_SQL} = ?${parameter} AND ${predicate.sql})`);
      params.push(channel, ...predicate.params);
      parameter = predicate.nextParameter;
    }
  }

  const excludedDimensions: [string, string | null | undefined][] = [
    ["COALESCE(device, 'Unknown')", filters.excludeDevice],
    ["COALESCE(browser, 'Unknown')", filters.excludeBrowser],
    ["COALESCE(os, 'Unknown')", filters.excludeOs],
    ["COALESCE(country, 'Unknown')", filters.excludeCountry],
  ];
  for (const [expression, value] of excludedDimensions) {
    if (value) {
      clauses.push(`${expression} <> ?${parameter}`);
      params.push(value);
      parameter += 1;
    }
  }

  if (filters.excludeCity) {
    const colon = filters.excludeCity.indexOf(':');
    if (colon > 0 && colon < filters.excludeCity.length - 1) {
      clauses.push(
        `NOT (COALESCE(country, 'Unknown') = ?${parameter} AND COALESCE(city, 'Unknown') = ?${parameter + 1})`,
      );
      params.push(filters.excludeCity.slice(0, colon), filters.excludeCity.slice(colon + 1));
      parameter += 2;
    }
  }

  return { sql: clauses.length > 0 ? ` AND ${clauses.join(' AND ')}` : '', params };
}

function buildSeries(buckets: string[], rows: SeriesRow[], bounceRows: SeriesBounceRow[]): SeriesPoint[] {
  const byBucket = new Map(rows.map((row) => [row.bucket, row]));
  const bounceByBucket = new Map(bounceRows.map((row) => [row.bucket, row]));

  return buckets.map((bucket) => {
    const row = byBucket.get(bucket);
    const bounce = bounceByBucket.get(bucket);
    const visitors = row?.visitors ?? 0;

    return {
      bucket,
      visitors,
      views: row?.views ?? 0,
      likes: row?.likes ?? 0,
      bounce_rate: bounce && bounce.visitors > 0 ? bounce.bounced / bounce.visitors : null,
      avg_engaged_seconds: seconds(row?.avg_engaged_ms ?? null),
      views_per_visitor: row && visitors > 0 ? row.hashed_views / visitors : null,
    };
  });
}

function sourceName(row: Omit<SeriesSourceRow, 'bucket'>): string {
  if (row.source_group === 'direct' || row.source_group === 'internal' || !row.referrer || row.referrer === 'other') {
    return CHANNEL_LABELS[row.source_group];
  }

  return referrerName(row.referrer);
}

export function rankedSources(rows: Omit<SeriesSourceRow, 'bucket'>[]): TopSource[] {
  const sources = new Map<string, TopSource>();
  for (const row of rows) {
    const name = sourceName(row);
    const channel = row.source_group;
    const key = `${channel}\u0000${name}`;
    const existing = sources.get(key);
    if (existing) {
      existing.views += row.views;
    } else {
      sources.set(key, { name, channel, views: row.views });
    }
  }

  return [...sources.values()].sort((a, b) => b.views - a.views || a.name.localeCompare(b.name));
}

function topSourceByBucket(rows: SeriesSourceRow[]): Map<string, TopSource> {
  const buckets = new Map<string, SeriesSourceRow[]>();
  for (const row of rows) {
    const sources = buckets.get(row.bucket) ?? [];
    sources.push(row);
    buckets.set(row.bucket, sources);
  }

  return new Map([...buckets].map(([bucket, sources]) => [bucket, rankedSources(sources)[0]]));
}

function topPageByBucket(rows: SeriesTopPageRow[]): Map<string, TopPage> {
  return new Map(rows.map(({ bucket, ...page }) => [bucket, page]));
}

function toTotals(totals: TotalsRow, bounce: BounceRow): Totals {
  return {
    visitors: totals.visitors,
    views: totals.views,
    likes: totals.likes,
    bounce_rate: bounce.visitors > 0 ? bounce.bounced / bounce.visitors : null,
    avg_engaged_seconds: seconds(totals.avg_engaged_ms),
    avg_scroll_depth: totals.avg_scroll_depth,
    // Rows from before the v1 upgrade have no visitor hash, so only hashed views are divided.
    views_per_visitor: totals.visitors > 0 ? totals.hashed_views / totals.visitors : null,
    external_views: totals.external_views,
  };
}

/**
 * What a report reads. Over all sites, a page is named by its site and its slug or path, such as
 * `example.com/blog/hello`: otherwise the homepages of two sites would be one page. SQLite merges the
 * inner query into the outer one, so each site still uses its index on time.
 */
function reportScope(site: string): { events: string; ofSite: string } {
  if (site !== ALL_SITES) {
    return { events: 'events', ofSite: 'site = ?1' };
  }

  // A row added by hand can hold the domain with "www." or capitals.
  const name = "CASE WHEN s.domain LIKE 'www.%' THEN lower(substr(s.domain, 5)) ELSE lower(s.domain) END";
  return {
    events: `(
      SELECT e.id, e.type, e.created_at, e.value, e.visitor_hash, e.engaged_ms, e.scroll_depth, e.source_group,
        e.country, e.city, e.browser, e.os, e.device, e.utm_source, e.utm_medium, e.utm_campaign,
        ${name} || '/' || e.slug AS slug,
        CASE WHEN e.type IN ('outbound', 'click') THEN e.path ELSE ${name} || e.path END AS path,
        CASE WHEN e.type = 'missing' AND e.referrer LIKE '/%' THEN ${name} || e.referrer ELSE e.referrer END AS referrer
      FROM sites AS s CROSS JOIN events AS e ON e.site = s.id
      WHERE s.removed_at IS NULL
    )`,
    // Always true, and keeps ?1 in use.
    ofSite: '?1 IS NOT NULL',
  };
}

/**
 * Finds the stored slug for a pasted page path within the current and previous windows,
 * matching with or without a trailing slash.
 */
export async function resolvePageSlug(
  db: D1Database,
  site: string,
  path: string,
  window: PeriodWindow,
): Promise<string | null> {
  const { events, ofSite } = reportScope(site);
  const altPath = path === '/' ? '/' : path.endsWith('/') ? path.slice(0, -1) : `${path}/`;
  const row = await db
    .prepare(
      `SELECT slug FROM ${events}
      WHERE ${ofSite} AND ((created_at >= ?2 AND created_at < ?3) OR (created_at >= ?4 AND created_at < ?5))
        AND type = 'view' AND path IN (?6, ?7)
      ORDER BY created_at DESC LIMIT 1`,
    )
    .bind(site, sqlDateTime(window.from), sqlDateTime(window.currentLimit), sqlDateTime(window.previousFrom), sqlDateTime(window.previousLimit), path, altPath)
    .first<{ slug: string }>();
  return row?.slug ?? null;
}

/**
 * Visitors with a page view in the last five minutes, under the same filters as the report.
 */
export async function getLiveVisitors(
  db: D1Database,
  site: string,
  filters: BreakdownFilters,
  page: string | null = null,
  now: Date = new Date(),
): Promise<number> {
  const { events, ofSite } = reportScope(site);
  const filter = breakdownFilter(filters, 5);
  const row = await db
    .prepare(
      `SELECT COUNT(DISTINCT visitor_hash) AS live FROM ${events}
      WHERE ${ofSite} AND created_at >= ?2 AND created_at < ?3 AND type = 'view'
        AND (?4 IS NULL OR slug = ?4)${filter.sql}`,
    )
    .bind(
      site,
      sqlDateTime(new Date(now.getTime() - LIVE_WINDOW_MS)),
      sqlDateTime(nextSecond(now)),
      page,
      ...filter.params,
    )
    .first<{ live: number }>();
  return row?.live ?? 0;
}

export async function searchPages(db: D1Database, site: string, query: string, offset: number) {
  const { events, ofSite } = reportScope(site);
  const terms = [...new Set(query.split(/\s+/))];
  // Score distinct paths once. For abbreviated words, consume characters in order
  // without treating user input as a wildcard pattern or backtracking through a path.
  const { results } = await db.prepare(`
    WITH paths AS (
      SELECT slug, path, COUNT(*) AS views
      FROM ${events}
      WHERE ${ofSite} AND type = 'view' AND created_at < ?4
      GROUP BY slug, path
    ), scored AS MATERIALIZED (
      SELECT slug, path, views, CASE
        WHEN slug = ?2 COLLATE NOCASE OR path = ?2 COLLATE NOCASE THEN 4
        WHEN instr(lower(paths.path), lower(?2)) OR instr(lower(slug), lower(?2)) THEN 3
        ELSE (
          SELECT MIN(CASE
            WHEN instr(lower(paths.path), lower(term.value)) OR instr(lower(slug), lower(term.value)) THEN 2
            WHEN length(term.value) BETWEEN 3 AND 32 AND term.value NOT GLOB '*[^a-zA-Z0-9]*'
              AND EXISTS (
                WITH RECURSIVE scan(rest, letters) AS (
                  VALUES (lower(paths.path), lower(term.value)), (lower(slug), lower(term.value))
                  UNION ALL
                  SELECT substr(rest, instr(rest, substr(letters, 1, 1)) + 1), substr(letters, 2)
                  FROM scan WHERE letters <> '' AND instr(rest, substr(letters, 1, 1)) > 0
                )
                SELECT 1 FROM scan WHERE letters = ''
              ) THEN 1
            ELSE 0
          END) FROM json_each(?5) AS term
        )
      END AS score FROM paths
    ), ranked AS (
      SELECT slug, path, score, SUM(views) OVER (PARTITION BY slug) AS hits,
        ROW_NUMBER() OVER (PARTITION BY slug ORDER BY score DESC, views DESC, path) AS position
      FROM scored WHERE score > 0
    )
    SELECT slug, path FROM ranked WHERE position = 1
    ORDER BY score DESC, hits DESC, slug
    LIMIT 11 OFFSET ?3
  `).bind(site, query, offset, sqlDateTime(nextSecond(new Date())), JSON.stringify(terms)).all<{ slug: string; path: string }>();

  return { pages: results.slice(0, 10), more: results.length > 10 };
}

// All matcher values here are fixed application definitions. Inlining the escaped
// constants leaves D1's bound parameter budget for the user's report filters.
export function knownReferrerLabelSql(otherwise: string): string {
  function literal(value: string | number) {
    return "'" + String(value).replaceAll("'", "''") + "'";
  }

  const cases = knownReferrerGroupMatchers().map(({ name }) => {
    const predicate = referrerPredicate(name, 1);
    const condition = predicate.sql.replace(/\?(\d+)/g, (_, index) => literal(predicate.params[Number(index) - 1]));
    return `WHEN ${condition} THEN ${literal(name)}`;
  });
  return `CASE ${cases.join(' ')} ELSE ${otherwise} END`;
}

function referrerLabelSql(): string {
  return knownReferrerLabelSql("COALESCE(referrer, 'other')");
}

// A missing page was reached from a page on the site itself (kept as it is), from a website, or unknown.
const missingSourceSql = `CASE
  WHEN referrer IN ('direct', 'other', 'internal') THEN NULL
  WHEN instr(referrer, '/') THEN referrer
  ELSE ${referrerLabelSql()}
END`;

const taggedView = '(utm_source IS NOT NULL OR utm_medium IS NOT NULL OR utm_campaign IS NOT NULL)';

const readingCounts = `
  COUNT(CASE WHEN type = 'view' AND engaged_ms > 0 AND scroll_depth IS NOT NULL THEN 1 END) AS reading_views,
  COUNT(CASE WHEN type = 'view' AND engaged_ms >= 10000 AND scroll_depth >= 90 THEN 1 END) AS completed_reads`;

export async function sourceQuality(
  db: D1Database,
  site: string,
  bounds: { from: Date; end: Date },
  page: string | null,
  filters: BreakdownFilters,
  group: QualityGroup,
): Promise<SourceQuality[]> {
  const { events, ofSite } = reportScope(site);
  const filter = breakdownFilter(filters, page ? 5 : 4);
  const args = [site, sqlDateTime(bounds.from), sqlDateTime(bounds.end), ...(page ? [page] : []), ...filter.params];
  let label = EFFECTIVE_SOURCE_GROUP_SQL;
  let detail = 'NULL';
  let scope = filters.channel === 'internal' ? '' : " AND source_group <> 'internal'";
  let groupBy = '1';
  let limit = 10;
  if (group === 'referrers') {
    label = referrerLabelSql();
    detail = EFFECTIVE_SOURCE_GROUP_SQL;
    scope = " AND source_group NOT IN ('direct', 'internal')";
    groupBy = '1, 2';
    limit = 20;
  } else if (group === 'campaigns') {
    label = 'utm_source';
    scope = ' AND ' + taggedView;
    groupBy = 'utm_source, utm_medium, utm_campaign';
  }

  // Count site-wide visits before filtering, then count each visitor once per
  // source, including when the same visitor followed multiple aliases.
  const { results } = await db.prepare(`
    WITH traffic AS (
      SELECT type, slug, visitor_hash, engaged_ms, scroll_depth, referrer, source_group,
        utm_source, utm_medium, utm_campaign, country, city, device, browser, os,
        COUNT(*) OVER (PARTITION BY visitor_hash) AS site_views
      FROM ${events} WHERE ${ofSite} AND created_at >= ?2 AND created_at < ?3 AND type = 'view'
    )
    SELECT ${label} AS name, ${detail} AS detail, COUNT(*) AS views,
      ${group === 'campaigns' ? 'utm_medium AS medium, utm_campaign AS campaign,' : ''}
      COUNT(DISTINCT visitor_hash) AS visitors,
      COUNT(DISTINCT CASE WHEN site_views = 1 THEN visitor_hash END) AS bounced,
      ${readingCounts}, COUNT(scroll_depth) AS scroll_views, AVG(scroll_depth) AS avg_scroll_depth
    FROM traffic WHERE 1 ${page ? 'AND slug = ?4' : ''}${filter.sql}${scope}
    GROUP BY ${groupBy} ORDER BY views DESC, name, detail ${group === 'campaigns' ? ', medium, campaign' : ''} LIMIT ${limit}
  `).bind(...args).all<SourceQuality>();

  return results.map((row) => ({
    ...row,
    name: group === 'channels' ? CHANNEL_LABELS[row.name as SourceGroup] : row.name,
    detail: group === 'referrers' ? CHANNEL_LABELS[row.detail as SourceGroup] : row.detail,
  }));
}

export async function getBucketDetails(
  db: D1Database,
  site: string,
  bounds: { from: Date; end: Date },
  page: string | null,
  filters: BreakdownFilters,
): Promise<BucketDetails> {
  const { events, ofSite } = reportScope(site);
  const filter = breakdownFilter(filters, page ? 5 : 4);
  const where = `${ofSite} AND created_at >= ?2 AND created_at < ?3 AND type = 'view'${page ? ' AND slug = ?4' : ''}${filter.sql}`;
  const args = [site, sqlDateTime(bounds.from), sqlDateTime(bounds.end), ...(page ? [page] : []), ...filter.params];
  const [pages, sources] = await db.batch([
    db.prepare(`
      SELECT slug, MAX(path) AS path, COUNT(*) AS views, SUM(COUNT(*)) OVER () AS total
      FROM ${events} WHERE ${where}
      GROUP BY slug ORDER BY views DESC, slug ASC LIMIT 5`).bind(...args),
    db.prepare(`
      SELECT referrer, ${EFFECTIVE_SOURCE_GROUP_SQL} AS source_group, COUNT(*) AS views
      FROM ${events} WHERE ${where}${filters.channel === 'internal' ? '' : " AND source_group <> 'internal'"}
      GROUP BY 1, 2 ORDER BY views DESC, referrer ASC, 2 ASC LIMIT 100`).bind(...args),
  ]);
  const ranked = pages.results as (TopPage & { total: number })[];
  const candidates = sources.results as Omit<SeriesSourceRow, 'bucket'>[];

  return {
    views: ranked[0]?.total ?? 0,
    pages: ranked.map(({ slug, path, views }) => ({ slug, path, views })),
    sources: rankedSources(candidates).slice(0, 5),
  };
}

/**
 * Every statement filters ?1 site, ?2 window start, ?3 window end and, with a page filter, ?4 slug.
 */
export async function getBreakdown(
  db: D1Database,
  site: string,
  period: Period,
  page: string | null,
  now: Date = new Date(),
  tzOffsetMinutes: number = 0,
  breakdownFilters: BreakdownFilters = {},
  dates?: ReportDates,
  back = 0,
): Promise<Breakdown> {
  const { events, ofSite } = reportScope(site);
  const window = periodWindow(period, now, tzOffsetMinutes, dates, back);
  const reportEnd = new Date(Math.min(now.getTime(), window.end.getTime()));
  // tzOffsetMinutes is a validated integer, so it is safe to put in the SQL text.
  const localTime = `'${tzOffsetMinutes < 0 ? '-' : '+'}${Math.abs(tzOffsetMinutes)} minutes'`;
  const inWindow = `${ofSite} AND created_at >= ?2 AND created_at < ?3`;
  const tagged = Boolean(breakdownFilters.utm_source || breakdownFilters.utm_medium || breakdownFilters.utm_campaign);
  const sourceFiltersApplied = Boolean(
    tagged ||
    breakdownFilters.channel ||
      breakdownFilters.referrer ||
      breakdownFilters.excludeChannel ||
      breakdownFilters.excludeReferrer,
  );
  const cohortFiltersApplied =
    sourceFiltersApplied ||
    Boolean(
      breakdownFilters.device ||
        breakdownFilters.browser ||
        breakdownFilters.os ||
        breakdownFilters.country ||
        breakdownFilters.city ||
        breakdownFilters.excludePage ||
        breakdownFilters.excludeDevice ||
        breakdownFilters.excludeBrowser ||
        breakdownFilters.excludeOs ||
        breakdownFilters.excludeCountry ||
        breakdownFilters.excludeCity,
    );
  const currentFilter = breakdownFilter(breakdownFilters, page ? 5 : 4);
  const previousFilter = breakdownFilter(breakdownFilters, page ? 5 : 4);
  const comparedFilter = breakdownFilter(breakdownFilters, page ? 7 : 6);
  const currentPageClause = page ? ' AND slug = ?4' : '';
  const currentTypeClause = sourceFiltersApplied ? " AND type = 'view'" : " AND type IN ('view', 'like')";
  const currentWhere = `${inWindow}${currentPageClause}${currentTypeClause}${currentFilter.sql}`;
  const listedChannelWhere = breakdownFilters.channel === 'internal' ? '' : " AND source_group <> 'internal'";
  const views = `${currentWhere} AND type = 'view'`;
  const pageParam = page ? [page] : [];
  const currentParams = [
    site,
    sqlDateTime(window.from),
    sqlDateTime(window.currentLimit),
    ...pageParam,
    ...currentFilter.params,
  ];
  const previousParams = [
    site,
    sqlDateTime(window.previousFrom),
    sqlDateTime(window.previousLimit),
    ...pageParam,
    ...previousFilter.params,
  ];

  const totalsSql = `
    SELECT
      COUNT(DISTINCT CASE WHEN type = 'view' THEN visitor_hash END) AS visitors,
      COALESCE(SUM(CASE WHEN type = 'view' THEN 1 ELSE 0 END), 0) AS views,
      COALESCE(SUM(CASE WHEN type = 'view' AND visitor_hash IS NOT NULL THEN 1 ELSE 0 END), 0) AS hashed_views,
      COALESCE(SUM(CASE WHEN type = 'view' AND source_group <> 'internal' THEN 1 ELSE 0 END), 0) AS external_views,
      COALESCE(SUM(CASE WHEN type = 'like' THEN value ELSE 0 END), 0) AS likes,
      AVG(CASE WHEN type = 'view' AND engaged_ms > 0 THEN engaged_ms END) AS avg_engaged_ms,
      AVG(CASE WHEN type = 'view' AND scroll_depth IS NOT NULL THEN scroll_depth END) AS avg_scroll_depth,
      COUNT(DISTINCT CASE WHEN type = 'view' THEN slug END) AS pages
    FROM ${events} WHERE ${currentWhere}`;

  // The selected page/source defines the visitor cohort; bounce counts all site views for it.
  const cohortScope = `${inWindow}${currentPageClause}${currentFilter.sql}`;
  const pageVisitors =
    page || cohortFiltersApplied
      ? ` AND visitor_hash IN (SELECT DISTINCT visitor_hash FROM ${events} WHERE ${cohortScope} AND type = 'view' AND visitor_hash IS NOT NULL)`
      : '';
  const bounceSql = `
    SELECT COUNT(*) AS visitors, COALESCE(SUM(CASE WHEN n = 1 THEN 1 ELSE 0 END), 0) AS bounced
    FROM (
      SELECT visitor_hash, COUNT(*) AS n FROM ${events}
      WHERE ${inWindow} AND type = 'view' AND visitor_hash IS NOT NULL${pageVisitors}
      GROUP BY visitor_hash
    )`;

  const bucket = `strftime('${SQL_BUCKET_FORMATS[window.granularity]}', created_at, ${localTime})`;

  const seriesSql = `
    SELECT ${bucket} AS bucket,
      COALESCE(SUM(CASE WHEN type = 'view' THEN 1 ELSE 0 END), 0) AS views,
      COUNT(DISTINCT CASE WHEN type = 'view' THEN visitor_hash END) AS visitors,
      COALESCE(SUM(CASE WHEN type = 'view' AND visitor_hash IS NOT NULL THEN 1 ELSE 0 END), 0) AS hashed_views,
      COALESCE(SUM(CASE WHEN type = 'like' THEN value ELSE 0 END), 0) AS likes,
      AVG(CASE WHEN type = 'view' AND engaged_ms > 0 THEN engaged_ms END) AS avg_engaged_ms
    FROM ${events} WHERE ${currentWhere}
    GROUP BY bucket`;

  // Each visitor is placed in the bucket of their first view (or first view of the filtered page),
  // so a multi-page visit spanning buckets does not count as a bounce in each bucket.
  const firstViewConditions = [
    ...(page ? ['slug = ?4'] : []),
    ...(currentFilter.sql ? [currentFilter.sql.slice(5)] : []),
  ];
  const firstViewTime =
    firstViewConditions.length > 0
      ? `MIN(CASE WHEN ${firstViewConditions.join(' AND ')} THEN created_at END)`
      : 'MIN(created_at)';
  const firstBucket = `strftime('${SQL_BUCKET_FORMATS[window.granularity]}', ${firstViewTime}, ${localTime})`;
  const seriesBounceSql = `
    SELECT bucket, COUNT(*) AS visitors, COALESCE(SUM(CASE WHEN n = 1 THEN 1 ELSE 0 END), 0) AS bounced
    FROM (
      SELECT ${firstBucket} AS bucket, visitor_hash, COUNT(*) AS n FROM ${events}
      WHERE ${inWindow} AND type = 'view' AND visitor_hash IS NOT NULL${pageVisitors}
      GROUP BY visitor_hash
    )
    GROUP BY bucket`;

  // Three raw rows per bucket leave room to merge names such as t.co and twitter.com.
  const seriesSourceSql = `
    SELECT bucket, referrer, source_group, views FROM (
      SELECT bucket, referrer, source_group, views,
        ROW_NUMBER() OVER (PARTITION BY bucket ORDER BY views DESC, referrer ASC) AS source_rank
      FROM (
        SELECT ${bucket} AS bucket, referrer, ${EFFECTIVE_SOURCE_GROUP_SQL} AS source_group, COUNT(*) AS views
        FROM ${events} WHERE ${views}${breakdownFilters.channel === 'internal' ? '' : " AND source_group <> 'internal'"}
        GROUP BY 1, 2, 3
      )
    ) WHERE source_rank <= 3`;

  const listSql = (column: string, alias: string) => `
    SELECT COALESCE(${column}, 'Unknown') AS ${alias}, COUNT(*) AS views
    FROM ${events} WHERE ${views}
    GROUP BY 1 ORDER BY views DESC, 1 ASC LIMIT 10`;

  const current = (sql: string) => db.prepare(sql).bind(...currentParams);
  const previousWindow = (sql: string) => db.prepare(sql).bind(...previousParams);

  // The compared lists share filter values across the current and previous windows.
  const slugFilter = page ? ' AND slug = ?6' : '';
  const currentAll = `${ofSite} AND created_at >= ?2 AND created_at < ?3${slugFilter}${currentTypeClause}${comparedFilter.sql}`;
  const currentViews = `${currentAll} AND type = 'view'`;
  const previousViews = `${ofSite} AND created_at >= ?4 AND created_at < ?5 AND type = 'view'${slugFilter}${comparedFilter.sql}`;
  const entryCurrentViews = `${currentViews} AND source_group <> 'internal'`;
  const compared = (sql: string) =>
    db
      .prepare(sql)
      .bind(
        site,
        sqlDateTime(window.from),
        sqlDateTime(window.currentLimit),
        sqlDateTime(window.previousFrom),
        sqlDateTime(window.previousLimit),
        ...pageParam,
        ...comparedFilter.params,
      );

  const engagementColumns = ENGAGEMENT_BINS.map(({ min_seconds, max_seconds }, index) => {
    const upper = max_seconds === null ? '' : ` AND engaged_ms < ${max_seconds * 1000}`;
    return `COALESCE(SUM(CASE WHEN engaged_ms > 0 AND engaged_ms >= ${min_seconds * 1000}${upper} THEN 1 ELSE 0 END), 0) AS bin_${index}`;
  });
  const scrollColumns = SCROLL_BINS.map(({ min_depth, max_depth }, index) => {
    const upper = max_depth === null ? '' : ` AND scroll_depth < ${max_depth}`;
    return `COALESCE(SUM(CASE WHEN scroll_depth IS NOT NULL AND scroll_depth >= ${min_depth}${upper} THEN 1 ELSE 0 END), 0) AS scroll_${index}`;
  });

  // Sequence the whole site before filtering starting views. Otherwise a hidden
  // intermediate page would invent a transition or turn the previous view into an exit.
  // Historical windows have an exclusive end, so a view exactly 30 minutes before
  // it is still missing the final second of its follow-up.
  const lastObserved = Math.min(now.getTime(), window.end.getTime() - 1);
  const navigation = db
    .prepare(`
      WITH steps AS (
        SELECT path, slug, created_at, (${cohortScope}) AS relevant,
          LEAD(slug) OVER visitor AS next_slug, LEAD(path) OVER visitor AS next_path,
          LEAD(created_at) OVER visitor AS next_time
        FROM ${events} WHERE ${inWindow} AND type = 'view' AND visitor_hash IS NOT NULL
        WINDOW visitor AS (PARTITION BY visitor_hash, date(created_at) ORDER BY created_at, id)
      ), journeys AS (
        SELECT path, next_path, COUNT(*) AS n, NULL AS eligible_views, SUM(COUNT(*)) OVER () AS total
        FROM steps
        WHERE relevant AND next_slug <> slug AND next_slug IS NOT ?
          AND next_time <= datetime(created_at, '+30 minutes')
        GROUP BY path, next_path ORDER BY n DESC, path, next_path LIMIT ${PAGE_LIST_LIMIT}
      ), exits AS (
        SELECT path, NULL AS next_path, n, eligible_views, SUM(n) OVER () AS total
        FROM (
          SELECT path, COUNT(*) AS eligible_views,
            SUM(next_time IS NULL OR next_time > datetime(created_at, '+30 minutes')) AS n
          FROM steps WHERE relevant AND created_at <= ? AND time(created_at) < '23:30:00'
          GROUP BY path
        ) WHERE n > 0 ORDER BY n DESC, path LIMIT ${PAGE_LIST_LIMIT}
      )
      SELECT * FROM journeys UNION ALL SELECT * FROM exits`)
    .bind(...currentParams, breakdownFilters.excludePage ?? null, sqlDateTime(new Date(lastObserved - 30 * 60_000)));

  const queries = {
    navigation,
    outbound: current(`
      SELECT slug, path AS destination, COUNT(*) AS clicks, SUM(COUNT(*)) OVER () AS total FROM ${events}
      WHERE ${cohortScope} AND type = 'outbound'${tagged ? ' AND 0' : ''}
      GROUP BY slug, path ORDER BY clicks DESC, slug, path LIMIT ${PAGE_LIST_LIMIT}`),
    buttons: current(`
      SELECT path AS name, COUNT(*) AS clicks, COUNT(DISTINCT visitor_hash) AS visitors, SUM(COUNT(*)) OVER () AS total
      FROM ${events} WHERE ${cohortScope} AND type = 'click'
      GROUP BY path ORDER BY clicks DESC, path LIMIT ${PAGE_LIST_LIMIT}`),
    // Stored without a device, country or slug of its own, so no filter can apply. "AND 0" skips the scan.
    missing: db
      .prepare(`
        SELECT path, ${missingSourceSql} AS source, COUNT(*) AS hits, SUM(COUNT(*)) OVER () AS total FROM ${events}
        WHERE ${inWindow} AND type = 'missing'${page || cohortFiltersApplied ? ' AND 0' : ''}
        GROUP BY 1, 2 ORDER BY hits DESC, path, source LIMIT ${PAGE_LIST_LIMIT}`)
      .bind(...currentParams.slice(0, 3)),
    totals: current(totalsSql),
    bounce: current(bounceSql),
    previousTotals: previousWindow(totalsSql),
    previousBounce: previousWindow(bounceSql),
    series: current(seriesSql),
    previousSeries: previousWindow(seriesSql),
    seriesBounce: current(seriesBounceSql),
    previousSeriesBounce: previousWindow(seriesBounceSql),
    seriesSources: current(seriesSourceSql),
    seriesTopPages: current(`
      SELECT bucket, slug, path, views FROM (
        SELECT bucket, slug, path, views,
          ROW_NUMBER() OVER (PARTITION BY bucket ORDER BY views DESC, slug ASC) AS page_rank
        FROM (
          SELECT ${bucket} AS bucket, slug, MAX(path) AS path, COUNT(*) AS views
          FROM ${events} WHERE ${views}
          GROUP BY bucket, slug
        )
      ) WHERE page_rank = 1`),
    pages: compared(`
      SELECT cur.slug, cur.path, cur.views, cur.visitors, cur.timed_views, cur.avg_engaged_ms,
        cur.scroll_views, cur.avg_scroll_depth, cur.likes, cur.reading_views, cur.completed_reads,
        COALESCE(prev.views, 0) AS previous_views
      FROM (
        SELECT slug, MAX(path) AS path,
          COALESCE(SUM(CASE WHEN type = 'view' THEN 1 ELSE 0 END), 0) AS views,
          COUNT(DISTINCT CASE WHEN type = 'view' THEN visitor_hash END) AS visitors,
          COALESCE(SUM(CASE WHEN type = 'view' AND engaged_ms > 0 THEN 1 ELSE 0 END), 0) AS timed_views,
          AVG(CASE WHEN type = 'view' AND engaged_ms > 0 THEN engaged_ms END) AS avg_engaged_ms,
          COALESCE(SUM(CASE WHEN type = 'view' AND scroll_depth IS NOT NULL THEN 1 ELSE 0 END), 0) AS scroll_views,
          AVG(CASE WHEN type = 'view' AND scroll_depth IS NOT NULL THEN scroll_depth END) AS avg_scroll_depth,
          ${readingCounts},
          COALESCE(SUM(CASE WHEN type = 'like' THEN value ELSE 0 END), 0) AS likes
        FROM ${events} WHERE ${currentAll}
        GROUP BY slug ORDER BY views DESC, slug ASC LIMIT ${PAGE_LIST_LIMIT}
      ) AS cur
      LEFT JOIN (
        SELECT slug, COUNT(*) AS views FROM ${events} WHERE ${previousViews} GROUP BY slug
      ) AS prev ON prev.slug = cur.slug
      ORDER BY cur.views DESC, cur.slug ASC`),
    entryPages: compared(`
      SELECT cur.slug, cur.path, cur.views, cur.visitors, cur.timed_views, cur.avg_engaged_ms,
        cur.scroll_views, cur.avg_scroll_depth, 0 AS likes, COALESCE(prev.views, 0) AS previous_views
      FROM (
        SELECT slug, MAX(path) AS path, COUNT(*) AS views,
          COUNT(DISTINCT visitor_hash) AS visitors,
          COALESCE(SUM(CASE WHEN engaged_ms > 0 THEN 1 ELSE 0 END), 0) AS timed_views,
          AVG(CASE WHEN engaged_ms > 0 THEN engaged_ms END) AS avg_engaged_ms,
          COALESCE(SUM(CASE WHEN scroll_depth IS NOT NULL THEN 1 ELSE 0 END), 0) AS scroll_views,
          AVG(CASE WHEN scroll_depth IS NOT NULL THEN scroll_depth END) AS avg_scroll_depth
        FROM ${events} WHERE ${entryCurrentViews} GROUP BY slug
        ORDER BY views DESC, slug ASC LIMIT ${PAGE_LIST_LIMIT}
      ) AS cur
      LEFT JOIN (
        SELECT slug, COUNT(*) AS views FROM ${events} WHERE ${previousViews} AND source_group <> 'internal' GROUP BY slug
      ) AS prev ON prev.slug = cur.slug
      ORDER BY cur.views DESC, cur.slug ASC`),
    channels: compared(`
      SELECT cur.channel, cur.views, cur.visitors, cur.timed_views, cur.avg_engaged_ms,
        COALESCE(prev.views, 0) AS previous_views
      FROM (
        SELECT ${EFFECTIVE_SOURCE_GROUP_SQL} AS channel, COUNT(*) AS views,
          COUNT(DISTINCT visitor_hash) AS visitors,
          COALESCE(SUM(CASE WHEN engaged_ms > 0 THEN 1 ELSE 0 END), 0) AS timed_views,
          AVG(CASE WHEN engaged_ms > 0 THEN engaged_ms END) AS avg_engaged_ms
        FROM ${events} WHERE ${currentViews}${listedChannelWhere}
        GROUP BY channel
      ) AS cur
      LEFT JOIN (
        SELECT ${EFFECTIVE_SOURCE_GROUP_SQL} AS channel, COUNT(*) AS views
        FROM ${events} WHERE ${previousViews}${listedChannelWhere}
        GROUP BY channel
      ) AS prev ON prev.channel = cur.channel
      ORDER BY cur.views DESC, cur.channel ASC`),
    referrers: current(`
      SELECT COALESCE(referrer, 'other') AS referrer, ${EFFECTIVE_SOURCE_GROUP_SQL} AS channel, COUNT(*) AS views
      FROM ${events} WHERE ${views} AND source_group NOT IN ('internal', 'direct')
      GROUP BY 1, 2 ORDER BY views DESC LIMIT 100`),
    previousReferrers: previousWindow(`
      SELECT COALESCE(referrer, 'other') AS referrer, ${EFFECTIVE_SOURCE_GROUP_SQL} AS channel, COUNT(*) AS views
      FROM ${events} WHERE ${views} AND source_group NOT IN ('internal', 'direct')
      GROUP BY 1, 2 ORDER BY views DESC LIMIT 500`),
    // Only the fading-page note reads this, and it is off with a page filter. "AND 0" makes SQLite
    // skip the scan while ?4 stays bound.
    previousTopPages: previousWindow(`
      SELECT slug, MAX(path) AS path, COUNT(*) AS views
      FROM ${events} WHERE ${views}${page ? ' AND 0' : ''}
      GROUP BY slug ORDER BY views DESC, slug ASC LIMIT 20`),
    hours: current(`
      SELECT CAST(strftime('%w', created_at, ${localTime}) AS INTEGER) AS weekday,
        CAST(strftime('%H', created_at, ${localTime}) AS INTEGER) AS hour,
        COUNT(*) AS views
      FROM ${events} WHERE ${views}
      GROUP BY weekday, hour ORDER BY weekday, hour`),
    engagement: current(`
      SELECT ${readingCounts}, ${[...engagementColumns, ...scrollColumns].join(', ')}
      FROM ${events} WHERE ${views} AND (engaged_ms > 0 OR scroll_depth IS NOT NULL)`),
    campaigns: compared(`
      SELECT cur.*, COALESCE(prev.views, 0) AS previous_views
      FROM (
        SELECT utm_source AS source, utm_medium AS medium, utm_campaign AS campaign, COUNT(*) AS views
        FROM ${events} WHERE ${currentViews} AND ${taggedView}
        GROUP BY utm_source, utm_medium, utm_campaign ORDER BY views DESC, source ASC LIMIT 10
      ) AS cur
      LEFT JOIN (
        SELECT utm_source, utm_medium, utm_campaign, COUNT(*) AS views
        FROM ${events} WHERE ${previousViews} AND ${taggedView}
        GROUP BY utm_source, utm_medium, utm_campaign
      ) AS prev ON prev.utm_source IS cur.source AND prev.utm_medium IS cur.medium AND prev.utm_campaign IS cur.campaign
      ORDER BY cur.views DESC, cur.source ASC`),
    countries: current(`
      SELECT COALESCE(country, 'Unknown') AS code, COUNT(*) AS views
      FROM ${events} WHERE ${views}
      GROUP BY 1 ORDER BY views DESC, code ASC`),
    cities: current(`
      SELECT COALESCE(city, 'Unknown') AS city, COALESCE(country, 'Unknown') AS country, COUNT(*) AS views
      FROM ${events} WHERE ${views}
      GROUP BY 1, 2 ORDER BY views DESC, city ASC LIMIT 50`),
    browsers: current(listSql('browser', 'name')),
    operatingSystems: current(listSql('os', 'name')),
    devices: current(`
      SELECT COALESCE(device, 'Unknown') AS name, COUNT(*) AS views,
        COALESCE(SUM(CASE WHEN engaged_ms > 0 THEN 1 ELSE 0 END), 0) AS timed_views,
        AVG(CASE WHEN engaged_ms > 0 THEN engaged_ms END) AS avg_engaged_ms
      FROM ${events} WHERE ${views}
      GROUP BY 1 ORDER BY views DESC, 1 ASC LIMIT 10`),
  };

  const queryNames = Object.keys(queries) as (keyof typeof queries)[];
  const results = await db.batch(Object.values(queries));
  const rows = <T>(name: keyof typeof queries) => results[queryNames.indexOf(name)].results as T[];
  const [totals] = rows<TotalsRow>('totals');
  const [bounce] = rows<BounceRow>('bounce');
  const [previousTotals] = rows<TotalsRow>('previousTotals');
  const [previousBounce] = rows<BounceRow>('previousBounce');

  const seriesRows = rows<SeriesRow>('series');
  let currentBuckets = window.buckets;
  if (period === 'all') {
    const currentBucket = window.buckets.at(-1);
    if (currentBucket) {
      const firstBucket = seriesRows.reduce<string | null>(
        (first, row) => (first === null || row.bucket < first ? row.bucket : first),
        null,
      );
      currentBuckets = firstBucket ? window.buckets.filter((bucket) => bucket >= firstBucket) : [currentBucket];
    }
  }

  const currentSeries = buildSeries(currentBuckets, seriesRows, rows<SeriesBounceRow>('seriesBounce'));
  const topSources = topSourceByBucket(rows<SeriesSourceRow>('seriesSources'));
  const topPages = topPageByBucket(rows<SeriesTopPageRow>('seriesTopPages'));
  const points = currentSeries.map((point) => ({
    ...point,
    top_source: topSources.get(point.bucket) ?? null,
    top_page: topPages.get(point.bucket) ?? null,
  }));
  const previousSeries = buildSeries(
    window.previousBuckets,
    rows<SeriesRow>('previousSeries'),
    rows<SeriesBounceRow>('previousSeriesBounce'),
  );

  const pageRows = <T extends PageBreakdown>(name: 'pages' | 'entryPages') =>
    rows<Omit<T, 'avg_engaged_seconds'> & { avg_engaged_ms: number | null }>(name).map(
      ({ avg_engaged_ms, ...rest }) => ({ ...rest, avg_engaged_seconds: seconds(avg_engaged_ms) }),
    );

  const pages = pageRows<Breakdown['pages'][number]>('pages');
  const entryPages = pageRows<PageBreakdown>('entryPages');
  const journeys: Breakdown['journeys'] = [];
  const exits: Breakdown['exits'] = [];
  // Window totals include groups beyond the first 50 returned by each report.
  type NavigationRow = { path: string; n: number; total: number } & (
    | { next_path: string; eligible_views: null }
    | { next_path: null; eligible_views: number }
  );
  const steps = rows<NavigationRow>('navigation');
  let totalExits = 0;
  let totalTransitions = 0;
  for (const step of steps) {
    if (step.next_path === null) {
      exits.push({ path: step.path, exits: step.n, eligible_views: step.eligible_views });
      totalExits = step.total;
    } else {
      journeys.push({ path: step.path, next_path: step.next_path, transitions: step.n });
      totalTransitions = step.total;
    }
  }

  const outbound = rows<Breakdown['outbound'][number] & { total: number }>('outbound');
  const buttons = rows<Breakdown['buttons'][number] & { total: number }>('buttons');
  const missing = rows<{ path: string; source: string | null; hits: number; total: number }>(
    'missing',
  );
  const channels = rows<{
    channel: SourceGroup;
    views: number;
    visitors: number;
    timed_views: number;
    avg_engaged_ms: number | null;
    previous_views: number;
  }>('channels').map(({ avg_engaged_ms, ...rest }) => ({ ...rest, avg_engaged_seconds: seconds(avg_engaged_ms) }));

  const previousReferrerViews = new Map<string, number>();
  for (const row of rows<{ referrer: string; channel: SourceGroup; views: number }>('previousReferrers')) {
    const name = referrerName(row.referrer);
    const key = `${row.channel}\u0000${name}`;
    previousReferrerViews.set(key, (previousReferrerViews.get(key) ?? 0) + row.views);
  }

  const referrers = new Map<string, { name: string; channel: SourceGroup; views: number; previous_views: number }>();
  for (const row of rows<{ referrer: string; channel: SourceGroup; views: number }>('referrers')) {
    const name = referrerName(row.referrer);
    const channel = row.channel;
    const key = `${channel}\u0000${name}`;
    const entry = referrers.get(key);
    if (entry) {
      entry.views += row.views;
    } else {
      referrers.set(key, {
        name,
        channel,
        views: row.views,
        previous_views: previousReferrerViews.get(key) ?? 0,
      });
    }
  }

  // SQLite's %w has Sunday as 0; the dashboard wants Monday as 0.
  const hours = rows<{ weekday: number; hour: number; views: number }>('hours').map((row) => ({
    day: (row.weekday + 6) % 7,
    hour: row.hour,
    views: row.views,
  }));
  hours.sort((a, b) => a.day - b.day || a.hour - b.hour);

  const [engagementRow] = rows<Record<string, number>>('engagement');
  const engagementBins = ENGAGEMENT_BINS.map((bin, index) => ({ ...bin, views: engagementRow[`bin_${index}`] }));
  const scrollBins = SCROLL_BINS.map((bin, index) => ({ ...bin, views: engagementRow[`scroll_${index}`] }));

  const summaryTotals = toTotals(totals, bounce);

  const breakdown: Omit<Breakdown, 'insights'> = {
    site,
    period,
    page,
    range: { from: window.from.toISOString(), to: reportEnd.toISOString() },
    back,
    previous_range: period === 'all' ? null : {
      from: window.previousFrom.toISOString(),
      to: window.previousEnd.toISOString(),
    },
    generated_at: now.toISOString(),
    ongoing: period === 'all' || now < window.end,
    tz_offset: tzOffsetMinutes,
    summary: {
      ...summaryTotals,
      pages: totals.pages,
    },
    previous: toTotals(previousTotals, previousBounce),
    series: { granularity: window.granularity, points, previous: previousSeries },
    pages,
    visitor_views: totals.hashed_views,
    journeys,
    exits,
    outbound: outbound.map(({ slug, destination, clicks }) => ({ slug, destination, clicks })),
    buttons: buttons.map(({ name, clicks, visitors }) => ({ name, clicks, visitors })),
    missing: missing.map(({ path, source, hits }) => ({ path, source, hits })),
    missing_hits: page || cohortFiltersApplied ? null : (missing[0]?.total ?? 0),
    reader_totals: {
      reading_views: engagementRow.reading_views,
      completed_reads: engagementRow.completed_reads,
      transitions: totalTransitions,
      exits: totalExits,
      clicks: outbound[0]?.total ?? 0,
      button_clicks: buttons[0]?.total ?? 0,
    },
    entry_pages: entryPages,
    channels,
    referrers: [...referrers.values()]
      .sort((a, b) => b.views - a.views || a.name.localeCompare(b.name) || a.channel.localeCompare(b.channel))
      .slice(0, 20),
    hours,
    engagement: { bins: engagementBins, total: engagementBins.reduce((sum, bin) => sum + bin.views, 0) },
    scroll: { bins: scrollBins, total: scrollBins.reduce((sum, bin) => sum + bin.views, 0) },
    campaigns: rows<{ source: string | null; medium: string | null; campaign: string | null; views: number; previous_views: number }>('campaigns'),
    countries: rows<{ code: string; views: number }>('countries'),
    cities: rows<{ city: string; country: string; views: number }>('cities'),
    browsers: rows<{ name: string; views: number }>('browsers'),
    operating_systems: rows<{ name: string; views: number }>('operatingSystems'),
    devices: rows<{ name: string; views: number; timed_views: number; avg_engaged_ms: number | null }>('devices').map(
      ({ avg_engaged_ms, ...rest }) => ({ ...rest, avg_engaged_seconds: seconds(avg_engaged_ms) }),
    ),
  };

  return { ...breakdown, insights: buildInsights(breakdown, rows<PreviousPage>('previousTopPages')) };
}
