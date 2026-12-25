import { dateRangeError, localDate, maxBack } from './report-dates';
import { ALL_SITES } from './all-sites';
import { breakdownCacheKey } from './cache';
import type { BreakdownFilters, Env, Period, Site } from './types';
import {
  CORS_HEADERS,
  bucketBounds,
  type PageParam,
  periodWindow,
  type PeriodWindow,
  classifyReferrer,
  escapeHtml,
  hashVisitor,
  isBotOrPrefetch,
  normalizeDomain,
  originMatchesDomain,
  parseChannelFilter,
  parsePageParam,
  parsePeriod,
  parseSitePageParam,
  parseReferrerFilter,
  parseTzOffset,
  parseUserAgent,
  readJsonBody,
  sanitizePath,
  sanitizeSlug,
  sanitizeString,
  sanitizeUtm,
  slugFromPath,
  taggedSourceGroup,
  utcDay,
} from './utils';
import {
  MAX_DAILY_LIKES,
  findSite,
  getBreakdown,
  getBucketDetails,
  getLiveVisitors,
  searchPages,
  sourceQuality,
  getBatchPageStats,
  getPopularPages,
  getSiteActivity,
  getDailySalt,
  getPageStats,
  createTablesIfNew,
  getRegisteredSites,
  insertSite,
  recordEngagement,
  recordLikeEvent,
  recordMissingPage,
  recordClick,
  recordOutbound,
  recordViewEvent,
  removeSite,
  resolvePageSlug,
  updateSite,
  type EventContext,
} from './db';
import { ADMIN_HEADERS, htmlCsp, serveDashboardAsset } from './dashboard';
import { BACKUP_CRON, runBackup } from './backup';
import { sendDueEmails } from './emails';
import { reportError } from './errors';
import { serveMcp } from './mcp';
import { loadPublicReport, noPublicPage, PUBLIC_PERIODS, type PublicPeriod, publicStatsPage } from './public-page';
import { TRACKER_JS } from '../generated/dashboard-assets.generated';

const MAX_ENGAGED_MS = 30 * 60 * 1000;
const MAX_BATCH_SLUGS = 50;
const MAX_POPULAR_PAGES = 100;

function publicJson(body: unknown, status: number = 200): Response {
  return Response.json(body, { status, headers: CORS_HEADERS });
}

/** Number() alone throws on some objects. */
function toNumber(value: unknown): number {
  return typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
}

function clientIp(request: Request): string {
  return request.headers.get('CF-Connecting-IP') || '127.0.0.1';
}

/**
 * The address that a rate limit counts. One IPv6 connection owns all addresses that start with the same four
 * groups, so it could take a new address for each request.
 */
function limitKey(ip: string): string {
  if (!ip.includes(':') || ip.includes('.')) {
    return ip;
  }

  const [start, end = []] = ip.split('::').map((part) => (part ? part.split(':') : []));
  const zeros = Array<string>(Math.max(0, 8 - start.length - end.length)).fill('0');
  return [...start, ...zeros, ...end].slice(0, 4).join(':');
}

// Legacy routes only: risanb.com calls them without `site` until it moves to /script.js.
function legacyDefaultSite(env: Env): string {
  return env.DEFAULT_SITE || 'risanb.com';
}

interface IngestRequest {
  body: Record<string, unknown>;
  site: Site;
  ip: string;
  userAgent: string;
}

/**
 * Shared checks for every write route: rate limit first (before any DB work), then the
 * body, the site, and an Origin that belongs to the site.
 */
async function readIngest(
  request: Request,
  env: Env,
  limiter: RateLimit,
  legacy: boolean,
  limitPrefix = '',
): Promise<IngestRequest | Response> {
  const ip = clientIp(request);
  const { success } = await limiter.limit({ key: limitPrefix + limitKey(ip) });
  if (!success) {
    return publicJson({ error: 'Rate limit exceeded' }, 429);
  }

  const parsed = await readJsonBody(request);
  if ('error' in parsed) {
    return parsed.error === 'too_large'
      ? publicJson({ error: 'Body too large' }, 413)
      : publicJson({ error: 'Invalid JSON body' }, 400);
  }

  const { body } = parsed;

  const siteParam = sanitizeString(body.site, 253) || (legacy ? legacyDefaultSite(env) : '');
  if (!siteParam) {
    return publicJson({ error: 'Missing site' }, 400);
  }

  const site = await findSite(env.DB, siteParam);
  if (!site) {
    return publicJson({ error: 'Unknown site' }, 400);
  }

  if (!originMatchesDomain(request.headers.get('Origin'), site.domain)) {
    return publicJson({ error: 'Origin not allowed' }, 403);
  }

  return { body, site, ip, userAgent: request.headers.get('User-Agent') || '' };
}

async function eventContext(
  request: Request,
  env: Env,
  ingest: IngestRequest,
  slug: string,
  path: string,
): Promise<EventContext> {
  const salt = await getDailySalt(env.DB, utcDay());
  const visitorHash = await hashVisitor(salt, ingest.site.id, ingest.ip, ingest.userAgent);
  const cf = (request as unknown as { cf?: IncomingRequestCfProperties }).cf;
  const { browser, os, device } = parseUserAgent(ingest.userAgent);

  return {
    site: ingest.site.id,
    slug,
    path,
    visitorHash,
    country: cf?.country || null,
    city: cf?.city || null,
    browser,
    os,
    device,
  };
}

async function handleEvent(request: Request, env: Env, legacy: boolean): Promise<Response> {
  const ingest = await readIngest(request, env, env.EVENT_LIMITER, legacy);
  if (ingest instanceof Response) {
    return ingest;
  }

  const { body, site } = ingest;
  const bodySlug = sanitizeSlug(body.slug);
  let path = sanitizePath(body.path);
  if (!path && legacy && bodySlug) {
    path = `/${bodySlug}/`;
  }

  if (!path) {
    return publicJson({ error: 'Invalid or missing path' }, 400);
  }

  const slug = bodySlug || slugFromPath(path);
  if (!slug) {
    return publicJson({ error: 'Invalid slug' }, 400);
  }

  if (isBotOrPrefetch(request)) {
    const stats = await getPageStats(env.DB, site.id, slug);
    return publicJson({ ok: true, id: null, views: stats.views, likes: stats.likes, ignored: 'bot' });
  }

  const utmSource = sanitizeUtm(body.utm_source) ?? sanitizeUtm(body.ref);
  let source = classifyReferrer(body.referrer, site.domain);
  if (source.group === 'direct' && utmSource) {
    source = { host: utmSource, group: taggedSourceGroup(utmSource) };
  }

  const context = await eventContext(request, env, ingest, slug, path);
  const result = await recordViewEvent(env.DB, {
    ...context,
    referrer: source.host,
    sourceGroup: source.group,
    utmSource,
    utmMedium: sanitizeUtm(body.utm_medium),
    utmCampaign: sanitizeUtm(body.utm_campaign),
  });

  return publicJson({ ok: true, id: result.id, views: result.views, likes: result.likes });
}

async function handleLike(request: Request, env: Env, legacy: boolean): Promise<Response> {
  const ingest = await readIngest(request, env, env.LIKE_LIMITER, legacy);
  if (ingest instanceof Response) {
    return ingest;
  }

  const { body } = ingest;
  const bodyPath = sanitizePath(body.path);
  const slug = sanitizeSlug(body.slug) || (bodyPath ? slugFromPath(bodyPath) : '');
  if (!slug) {
    return publicJson({ error: 'Invalid or missing slug' }, 400);
  }

  const path = bodyPath || `/${slug}/`;
  const count = Math.min(Math.max(1, Math.trunc(toNumber(body.count)) || 1), MAX_DAILY_LIKES);
  const context = await eventContext(request, env, ingest, slug, path);
  const result = await recordLikeEvent(env.DB, { ...context, count });

  return publicJson({ ok: true, views: result.views, likes: result.likes });
}

/** A visit to the site's 404 page. It is stored without a visitor hash and never counts as a view. */
async function handleMissing(request: Request, env: Env): Promise<Response> {
  const ingest = await readIngest(request, env, env.EVENT_LIMITER, false);
  if (ingest instanceof Response) {
    return ingest;
  }

  const path = sanitizePath(ingest.body.path);
  if (!path) {
    return publicJson({ error: 'Invalid or missing path' }, 400);
  }

  if (!isBotOrPrefetch(request)) {
    const { referrer } = ingest.body;
    const source = classifyReferrer(referrer, ingest.site.domain);
    // For a link on the site itself, the page that holds it is what the owner needs.
    const linkedFrom = source.group === 'internal' ? sanitizePath(new URL(String(referrer).trim()).pathname) : source.host;
    await recordMissingPage(env.DB, ingest.site.id, path, linkedFrom ?? source.host, source.group);
  }

  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

function outboundDestination(value: unknown, site: string): string | null {
  if (typeof value !== 'string' || !value) {
    return null;
  }

  const domain = normalizeDomain(value);
  if (!domain || domain === site) {
    return null;
  }

  return value === domain || /^github\.com\/[\w-]{1,39}\/[\w.-]{1,100}$/.test(value) ? value : null;
}

/** The name that the owner gave to a button, in one line. */
function buttonName(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  const line = value.replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, ' ').trim();
  return [...line].slice(0, 64).join('').trim() || null;
}

async function handleViewUpdate(request: Request, env: Env, kind: 'engagement' | 'outbound' | 'click'): Promise<Response> {
  // Many clicks must not use up the limit of the page views.
  const ingest = await readIngest(request, env, env.EVENT_LIMITER, false, kind === 'click' ? 'click:' : '');
  if (ingest instanceof Response) {
    return ingest;
  }

  const id = toNumber(ingest.body.id);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return publicJson({ error: 'Invalid id' }, 400);
  }

  const destination = kind === 'outbound' ? outboundDestination(ingest.body.destination, ingest.site.domain) : null;
  if (kind === 'outbound' && !destination) {
    return publicJson({ error: 'Invalid destination' }, 400);
  }

  const button = kind === 'click' ? buttonName(ingest.body.name) : null;
  if (kind === 'click' && !button) {
    return publicJson({ error: 'Invalid name' }, 400);
  }

  const salt = await getDailySalt(env.DB, utcDay());
  const visitorHash = await hashVisitor(salt, ingest.site.id, ingest.ip, ingest.userAgent);
  const view = { site: ingest.site.id, id, visitorHash };
  if (destination) {
    await recordOutbound(env.DB, view, destination);
  } else if (button) {
    await recordClick(env.DB, view, button);
  } else {
    const sentMs = toNumber(ingest.body.engaged_ms);
    const engagedMs = Math.min(Math.max(0, Math.round(sentMs) || 0), MAX_ENGAGED_MS);
    let scrollDepth: number | null = null;
    if (typeof ingest.body.scroll_depth === 'number' && Number.isFinite(ingest.body.scroll_depth)) {
      scrollDepth = Math.min(100, Math.max(0, Math.round(ingest.body.scroll_depth)));
    }

    await recordEngagement(env.DB, { ...view, engagedMs, scrollDepth });
  }

  // Always 204: the caller must not learn whether the id belonged to them.
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

async function siteFromQuery(url: URL, env: Env, legacy: boolean): Promise<Site | Response> {
  const siteParam = sanitizeString(url.searchParams.get('site'), 253) || (legacy ? legacyDefaultSite(env) : '');
  if (!siteParam) {
    return publicJson({ error: 'Missing site' }, 400);
  }

  const site = await findSite(env.DB, siteParam);
  if (!site) {
    return publicJson({ error: 'Unknown site' }, 400);
  }

  return site;
}

async function handleStats(url: URL, env: Env, legacy: boolean): Promise<Response> {
  const site = await siteFromQuery(url, env, legacy);
  if (site instanceof Response) {
    return site;
  }

  const slug = sanitizeSlug(url.searchParams.get('slug'));
  if (!slug) {
    return publicJson({ error: 'Missing slug parameter' }, 400);
  }

  const stats = await getPageStats(env.DB, site.id, slug);
  return publicJson({ site: site.id, slug, views: stats.views, likes: stats.likes });
}

async function handleBatchStats(url: URL, env: Env): Promise<Response> {
  const site = await siteFromQuery(url, env, false);
  if (site instanceof Response) {
    return site;
  }

  const slugs = (url.searchParams.get('slugs') || '')
    .split(',')
    .map((s) => sanitizeSlug(s))
    .filter(Boolean)
    .slice(0, MAX_BATCH_SLUGS);
  const stats = await getBatchPageStats(env.DB, site.id, slugs);
  return publicJson({ site: site.id, stats });
}

/**
 * The most viewed pages of a site that switched the list on. The setting is read on every request, so
 * switching it off works at once; only the list itself is cached.
 */
async function handlePopular(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  // Any new prefix reads the database, so one address may not ask without end.
  const { success } = await env.EVENT_LIMITER.limit({ key: `popular:${limitKey(clientIp(request))}` });
  if (!success) {
    return publicJson({ error: 'Rate limit exceeded' }, 429);
  }

  const site = await siteFromQuery(url, env, false);
  if (site instanceof Response) {
    return site;
  }

  if (site.popular !== 1) {
    return publicJson({ error: 'The list of popular pages is off for this site' }, 403);
  }

  const requested = Math.trunc(Number(url.searchParams.get('limit') || NaN));
  const limit = Number.isFinite(requested) ? Math.min(Math.max(1, requested), MAX_POPULAR_PAGES) : 10;
  const prefix = sanitizeSlug((url.searchParams.get('prefix') ?? '').replace(/^[\s/]+/, ''));
  // Under /dashboard, so only requests that Access signed in could ever address the entry itself.
  const cacheKey = new Request(
    `${url.origin}/dashboard/api/popular/cache/v1?${new URLSearchParams({ site: site.id, prefix })}`,
  );
  const cache = typeof caches === 'undefined' ? null : caches.default;
  const cached = await cache?.match(cacheKey);
  const pages = cached
    ? await cached.json<Awaited<ReturnType<typeof getPopularPages>>>()
    : await getPopularPages(env.DB, site.id, prefix, MAX_POPULAR_PAGES);
  if (cache && !cached) {
    ctx.waitUntil(cache.put(cacheKey, Response.json(pages, { headers: { 'Cache-Control': 'public, max-age=600' } })));
  }

  return publicJson({ site: site.id, pages: pages.slice(0, limit) });
}

/** The statistics page of a site that switched it on. The setting is read on every request, as above. */
async function handlePublicPage(request: Request, url: URL, env: Env): Promise<Response> {
  const { success } = await env.EVENT_LIMITER.limit({ key: `public:${limitKey(clientIp(request))}` });
  if (!success) {
    return noPublicPage(429);
  }

  let id: string;
  try {
    id = decodeURIComponent(url.pathname.split('/')[2]);
  } catch {
    return noPublicPage();
  }

  const site = await findSite(env.DB, id);
  // Only by id: another site can have this text as its domain.
  if (site?.id !== id || site.public_stats !== 1) {
    return noPublicPage();
  }

  const requested = url.searchParams.get('period') ?? '';
  const period = Object.hasOwn(PUBLIC_PERIODS, requested) ? (requested as PublicPeriod) : '30d';
  const report = await loadPublicReport(env.DB, site.id, period);
  return report ? publicStatsPage(site, period, report) : noPublicPage(503);
}

async function routePublic(request: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  const { pathname } = url;
  const method = request.method;

  if (method === 'GET' && pathname === '/script.js') {
    return new Response(TRACKER_JS, {
      headers: {
        ...CORS_HEADERS,
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  }

  if (method === 'GET' && pathname === '/api/v1/health') {
    return publicJson({ status: 'ok', time: new Date().toISOString() });
  }

  // /api/v1/event is the older name: ad blockers block it because it looks like other trackers'
  // /api/event, so the tracker sends to /api/v1/views.
  if (method === 'POST' && (pathname === '/api/v1/views' || pathname === '/api/v1/event')) {
    return handleEvent(request, env, false);
  }

  if (method === 'POST' && pathname === '/api/v1/engagement') {
    return handleViewUpdate(request, env, 'engagement');
  }

  if (method === 'POST' && pathname === '/api/v1/clicks') {
    return handleViewUpdate(request, env, 'click');
  }

  if (method === 'POST' && pathname === '/api/v1/outbound') {
    return handleViewUpdate(request, env, 'outbound');
  }

  if (method === 'POST' && pathname === '/api/v1/missing') {
    return handleMissing(request, env);
  }

  if (method === 'POST' && pathname === '/api/v1/likes') {
    return handleLike(request, env, false);
  }

  if (method === 'GET' && pathname === '/api/v1/stats') {
    return handleStats(url, env, false);
  }

  if (method === 'GET' && pathname === '/api/v1/stats/batch') {
    return handleBatchStats(url, env);
  }

  if (method === 'GET' && pathname === '/api/v1/popular') {
    const response = await handlePopular(request, url, env, ctx);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }

  if (method === 'GET' && /^\/public\/[^/]+\/?$/.test(pathname)) {
    return handlePublicPage(request, url, env);
  }

  // Legacy aliases: remove after risanb.com moves to /script.js.
  if (method === 'POST' && pathname === '/api/views') {
    return handleEvent(request, env, true);
  }

  if (method === 'POST' && pathname === '/api/likes') {
    return handleLike(request, env, true);
  }

  if (method === 'GET' && pathname === '/api/stats') {
    return handleStats(url, env, true);
  }

  return new Response('Not Found', { status: 404, headers: CORS_HEADERS });
}

async function handlePublic(request: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  try {
    return await routePublic(request, env, ctx, url);
  } catch (err) {
    console.error(err);
    reportError(err, 'public request');
    const response = publicJson({ error: 'Internal error' }, 500);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }
}

function adminJson(body: unknown, status: number = 200): Response {
  return Response.json(body, { status, headers: ADMIN_HEADERS });
}

function accessRequiredPage(url: URL): Response {
  const target = escapeHtml(`${url.host}/dashboard`);
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Access required</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 640px; margin: 64px auto; padding: 0 20px; line-height: 1.6; color: #1b1c1d; background: #fbf9f5; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; background: #f3efe7; padding: 1px 4px; border-radius: 4px; }
  </style>
</head>
<body>
  <h1>Access required</h1>
  <p>This dashboard is protected by Cloudflare Access.</p>
  <p>Create a Zero Trust Access application for <code>${target}</code> (free for up to 50 users). See the README.</p>
</body>
</html>`;

  return new Response(html, {
    status: 403,
    headers: { ...ADMIN_HEADERS, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': htmlCsp() },
  });
}

/** The body of a change made in the dashboard. */
async function readAdminBody(request: Request, url: URL): Promise<Record<string, unknown> | Response> {
  // CSRF guard: only the dashboard page itself may change sites.
  if (request.headers.get('Origin') !== url.origin) {
    return adminJson({ error: 'Origin not allowed' }, 403);
  }

  const parsed = await readJsonBody(request);
  if ('error' in parsed) {
    return parsed.error === 'too_large'
      ? adminJson({ error: 'Body too large' }, 413)
      : adminJson({ error: 'Invalid JSON body' }, 400);
  }

  return parsed.body;
}

/** The dashboard asks for the sites first, so this is where a new install gets its tables. */
async function listSites(db: D1Database): Promise<Site[]> {
  try {
    return await getRegisteredSites(db);
  } catch {
    // Any other problem is still there on the second try.
    await createTablesIfNew(db);
    return await getRegisteredSites(db);
  }
}

async function handleAddSite(request: Request, env: Env, url: URL): Promise<Response> {
  const body = await readAdminBody(request, url);
  if (body instanceof Response) {
    return body;
  }

  const domain = normalizeDomain(body.domain);
  if (!domain) {
    return adminJson({ error: 'Enter a domain like example.com' }, 400);
  }

  const site = await insertSite(env.DB, domain, sanitizeString(body.name, 64));
  if (!site) {
    return adminJson({ error: `${domain} is already added` }, 409);
  }

  return adminJson({ site }, 201);
}

async function handleChangeSite(request: Request, env: Env, url: URL): Promise<Response> {
  const body = await readAdminBody(request, url);
  if (body instanceof Response) {
    return body;
  }

  const site = await findSite(env.DB, sanitizeString(body.id, 253));
  // Only by id: another site can have this text as its domain.
  if (!site || site.id !== body.id) {
    return adminJson({ error: 'Unknown site' }, 404);
  }

  if (request.method === 'DELETE') {
    const typed = typeof body.domain === 'string' ? body.domain.trim().toLowerCase() : '';
    if (!typed || typed !== site.domain.toLowerCase()) {
      return adminJson({ error: `Type ${site.domain} to remove this site` }, 400);
    }

    await removeSite(env.DB, site.id);
    return adminJson({ ok: true });
  }

  const name = body.name === undefined ? null : sanitizeString(body.name, 64);
  if (name === '') {
    return adminJson({ error: 'Enter a name for this site' }, 400);
  }

  if (body.popular !== undefined && typeof body.popular !== 'boolean') {
    return adminJson({ error: 'Invalid public list setting' }, 400);
  }

  if (body.public_stats !== undefined && typeof body.public_stats !== 'boolean') {
    return adminJson({ error: 'Invalid public page setting' }, 400);
  }

  const popular = body.popular ?? null;
  const publicStats = body.public_stats ?? null;
  if (name === null && popular === null && publicStats === null) {
    return adminJson({ error: 'Nothing to change' }, 400);
  }

  const updated = await updateSite(env.DB, site.id, { name, popular, publicStats });
  return updated ? adminJson({ site: updated }) : adminJson({ error: 'Unknown site' }, 404);
}

// Breakdowns are cached per data center to save D1 reads when the dashboard is reloaded.
const BREAKDOWN_CACHE_SECONDS: Record<Period, number> = {
  custom: 60,
  '24h': 60,
  '7d': 60,
  '30d': 600,
  '90d': 600,
  '12mo': 600,
  all: 600,
};

function breakdownResponse(body: BodyInit | null): Response {
  return new Response(body, { headers: { ...ADMIN_HEADERS, 'Content-Type': 'application/json' } });
}

function isAllSites(url: URL): boolean {
  return sanitizeString(url.searchParams.get('site'), 253) === ALL_SITES;
}

function reportFilters(url: URL): BreakdownFilters | Response {
  const query = url.searchParams;
  const text = (name: string, maxLength?: number) => parseBreakdownDimensionFilter(query.get(name), maxLength);
  const channel = parseChannelFilter(query.get('channel'));
  const parsed: [keyof BreakdownFilters, string, { value: string | null; valid: boolean }][] = [
    ['channel', 'channel', channel],
    ['referrer', 'referrer', parseReferrerFilter(query.get('referrer'), channel.value)],
    ['device', 'device', text('device')],
    ['browser', 'browser', text('browser')],
    ['os', 'operating system', text('os')],
    ['country', 'country', parseCountryFilter(query.get('country'))],
    ['city', 'city', parseCityFilter(query.get('city'))],
    // Over all sites, the name of a page starts with its site.
    ['excludePage', 'page exclusion', text('excludePage', isAllSites(url) ? 382 : 128)],
    ['excludeChannel', 'channel exclusion', parseChannelFilter(query.get('excludeChannel'))],
    ['excludeReferrer', 'referrer exclusion', parseReferrerExclusion(query.get('excludeReferrer'))],
    ['excludeDevice', 'device exclusion', text('excludeDevice')],
    ['excludeBrowser', 'browser exclusion', text('excludeBrowser')],
    ['excludeOs', 'operating system exclusion', text('excludeOs')],
    ['excludeCountry', 'country exclusion', parseCountryFilter(query.get('excludeCountry'))],
    ['excludeCity', 'city exclusion', parseCityFilter(query.get('excludeCity'))],
  ];
  const invalid = parsed.find(([, , { valid }]) => !valid);
  if (invalid) {
    return adminJson({ error: `Unknown ${invalid[1]}` }, 400);
  }

  const tags: Record<string, string> = {};
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign']) {
    const raw = query.get(key);
    if (!raw) {
      continue;
    }

    const value = sanitizeUtm(raw);
    if (!value || raw.length > 64 || /[\u0000-\u001f\u007f-\u009f]/.test(raw)) {
      return adminJson({ error: 'Invalid campaign filter' }, 400);
    }

    tags[key] = value;
  }

  return { ...tags, ...Object.fromEntries(parsed.map(([name, , { value }]) => [name, value])) };
}

/** The site of a report, or ALL_SITES. `version` keeps saved reports of other sites and other lists of sites apart. */
async function reportSite(env: Env, url: URL): Promise<{ id: string; version: string } | null> {
  if (isAllSites(url)) {
    const sites = await listSites(env.DB);
    return sites.length === 0
      ? null
      : { id: ALL_SITES, version: `${ALL_SITES}:${JSON.stringify(sites.map(({ id, domain, name }) => [id, domain, name]))}` };
  }

  const site = await findSite(env.DB, sanitizeString(url.searchParams.get('site'), 253));
  return site && { id: site.id, version: site.id };
}

function pageParam(url: URL): PageParam | null {
  const raw = url.searchParams.get('page');
  return isAllSites(url) ? parseSitePageParam(raw) : parsePageParam(raw);
}

/** A pasted path selects the slug it was last stored with: a page can set its own slug. */
async function selectedPage(
  env: Env,
  site: string,
  page: PageParam | null,
  window: PeriodWindow,
): Promise<string | null> {
  if (!page?.path) {
    return page?.slug ?? null;
  }

  return (await resolvePageSlug(env.DB, site, page.path, window)) ?? page.slug;
}

/** Kept out of the breakdown: that response is cached for up to 10 minutes. */
async function handleLive(url: URL, env: Env): Promise<Response> {
  const filters = reportFilters(url);
  if (filters instanceof Response) {
    return filters;
  }

  const site = await reportSite(env, url);
  if (!site) {
    return adminJson({ error: 'Unknown site' }, 404);
  }

  const recent = periodWindow('30d', new Date(), 0);
  const page = await selectedPage(env, site.id, pageParam(url), recent);
  return adminJson({ live: await getLiveVisitors(env.DB, site.id, filters, page) });
}

async function handleBreakdown(url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (!sanitizeString(url.searchParams.get('site'), 253)) {
    return adminJson({ error: 'Missing site' }, 400);
  }

  const period = parsePeriod(url.searchParams.get('period'));
  if (!period) {
    return adminJson({ error: 'Unknown period' }, 400);
  }

  const tzOffset = parseTzOffset(url.searchParams.get('tz'));
  if (tzOffset === null) {
    return adminJson({ error: 'Unknown time zone' }, 400);
  }

  const bucket = url.searchParams.get('bucket');
  const quality = url.searchParams.get('quality');
  const asOf = url.searchParams.get('asOf');
  const clock = new Date();
  const now = asOf === null ? clock : new Date(asOf);
  if (asOf !== null && (
    (bucket === null && quality === null) || !Number.isFinite(now.getTime()) ||
    now.getTime() < 0 || now > clock || now.toISOString() !== asOf
  )) {
    return adminJson({ error: 'Invalid report timestamp' }, 400);
  }

  const dates = period === 'custom' ? {
    from: url.searchParams.get('from') ?? '',
    to: url.searchParams.get('to') ?? '',
  } : undefined;
  if (dates) {
    const error = dateRangeError(dates, localDate(now, tzOffset));
    if (error) {
      return adminJson({ error }, 400);
    }
  }

  const step = url.searchParams.get('back') ?? '0';
  const back = Number(step);
  if (!/^\d{1,5}$/.test(step) || back > maxBack(period, now, tzOffset)) {
    return adminJson({ error: 'Invalid period offset' }, 400);
  }

  const window = periodWindow(period, now, tzOffset, dates, back);

  const filters = reportFilters(url);
  if (filters instanceof Response) {
    return filters;
  }

  const chosenPage = pageParam(url);
  // A path starts with a slash here, and a slug never does.
  const cachePage = chosenPage
    ? (chosenPage.path?.replace(/^(?!\/)/, '/') ?? (chosenPage.slug.startsWith('/') ? 'slug:' + chosenPage.slug : chosenPage.slug))
    : null;
  if (quality !== null && (bucket !== null || (quality !== 'channels' && quality !== 'referrers' && quality !== 'campaigns'))) {
    return adminJson({ error: 'Invalid traffic quality request' }, 400);
  }

  // Before the cache: a removed site must not show an older report.
  const site = await reportSite(env, url);
  if (!site) {
    return adminJson({ error: 'Unknown site' }, 404);
  }

  const cache = quality !== null || bucket !== null || typeof caches === 'undefined' ? null : caches.default;
  const cacheKey = breakdownCacheKey(url.origin, site.version, period, cachePage, tzOffset, filters, dates, back);
  const cached = await cache?.match(cacheKey);
  if (cached) {
    return breakdownResponse(cached.body);
  }

  const bounds = bucket === null ? null : bucketBounds(window, bucket, tzOffset);
  if (bucket !== null && !bounds) {
    return adminJson({ error: 'This interval is outside the current report. Refresh the report and select a point again.' }, 400);
  }

  const page = await selectedPage(env, site.id, chosenPage, window);

  if (quality) {
    return adminJson(await sourceQuality(env.DB, site.id, { from: window.from, end: window.currentLimit }, page, filters, quality));
  }

  if (bounds) {
    return adminJson(await getBucketDetails(env.DB, site.id, bounds, page, filters));
  }

  const body = JSON.stringify(await getBreakdown(env.DB, site.id, period, page, now, tzOffset, filters, dates, back));
  if (cache) {
    const entry = new Response(body, {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': `public, max-age=${BREAKDOWN_CACHE_SECONDS[period]}`,
      },
    });
    ctx.waitUntil(cache.put(cacheKey, entry));
  }

  return breakdownResponse(body);
}

function parseBreakdownDimensionFilter(raw: string | null, maxLength = 128): { value: string | null; valid: boolean } {
  if (raw === null || raw === '') {
    return { value: null, valid: true };
  }

  if (raw.length > maxLength || /[\u0000-\u001f\u007f-\u009f]/.test(raw)) {
    return { value: null, valid: false };
  }

  return { value: raw, valid: true };
}

function parseCountryFilter(raw: string | null): { value: string | null; valid: boolean } {
  if (raw === null || raw === '') {
    return { value: null, valid: true };
  }

  // Cloudflare reports the Tor network as T1.
  if (raw !== 'Unknown' && raw !== 'T1' && !/^[A-Z]{2}$/.test(raw)) {
    return { value: null, valid: false };
  }

  return { value: raw, valid: true };
}

function parseCityFilter(raw: string | null): { value: string | null; valid: boolean } {
  if (raw === null || raw === '') {
    return { value: null, valid: true };
  }

  const colon = raw.indexOf(':');
  if (colon < 1 || colon === raw.length - 1 || raw.length > 193 || /[\u0000-\u001f\u007f-\u009f]/.test(raw)) {
    return { value: null, valid: false };
  }

  const country = parseCountryFilter(raw.slice(0, colon));
  const city = raw.slice(colon + 1);
  if (!country.valid || country.value === null || city.length > 128) {
    return { value: null, valid: false };
  }

  return { value: raw, valid: true };
}

function parseReferrerExclusion(raw: string | null): { value: string | null; valid: boolean } {
  if (raw === null || raw === '') {
    return { value: null, valid: true };
  }

  const colon = raw.indexOf(':');
  if (colon < 1 || colon === raw.length - 1 || raw.length > 262) {
    return { value: null, valid: false };
  }

  const channel = parseChannelFilter(raw.slice(0, colon));
  if (!channel.valid || channel.value === null) {
    return { value: null, valid: false };
  }

  const referrer = parseReferrerFilter(raw.slice(colon + 1), channel.value);
  if (!referrer.valid || referrer.value === null) {
    return { value: null, valid: false };
  }

  return { value: `${channel.value}:${referrer.value}`, valid: true };
}

async function routeAdmin(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  url: URL,
  access: CloudflareAccessContext,
): Promise<Response> {
  const { pathname } = url;
  const method = request.method;

  if (method === 'GET' && pathname === '/dashboard') {
    return serveDashboardAsset(request);
  }

  if (method === 'GET' && pathname === '/dashboard/api/me') {
    const identity = await access.getIdentity();
    return adminJson({ email: identity?.email ?? null });
  }

  if (method === 'GET' && pathname === '/dashboard/api/sites') {
    return adminJson({ sites: await listSites(env.DB) });
  }

  if (method === 'POST' && pathname === '/dashboard/api/sites') {
    return handleAddSite(request, env, url);
  }

  if ((method === 'PATCH' || method === 'DELETE') && pathname === '/dashboard/api/sites') {
    return handleChangeSite(request, env, url);
  }

  if (method === 'GET' && pathname === '/dashboard/api/sites/activity') {
    return adminJson({ activity: await getSiteActivity(env.DB) });
  }

  if (method === 'GET' && pathname === '/dashboard/api/pages') {
    const query = url.searchParams.get('q')?.trim();
    const offset = url.searchParams.get('offset') ?? '0';
    if (!query || query.length > 256 || !/^\d{1,9}$/.test(offset)) {
      return adminJson({ error: 'Enter a page path or slug and a valid offset.' }, 400);
    }

    const site = await reportSite(env, url);
    if (!site) {
      return adminJson({ error: 'Unknown site' }, 404);
    }

    return adminJson(await searchPages(env.DB, site.id, query, Number(offset)));
  }

  if (method === 'GET' && pathname === '/dashboard/api/live') {
    return handleLive(url, env);
  }

  if (method === 'GET' && pathname === '/dashboard/api/breakdown') {
    return handleBreakdown(url, env, ctx);
  }

  if (pathname === '/dashboard/api' || pathname.startsWith('/dashboard/api/')) {
    return adminJson({ error: 'Not found' }, 404);
  }

  if (method === 'GET') {
    return serveDashboardAsset(request);
  }

  return adminJson({ error: 'Not found' }, 404);
}

async function handleAdmin(request: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  // ctx.access is set only when Cloudflare Access authenticated this request; fail closed otherwise.
  const access = ctx.access;
  if (!access || (env.ACCESS_AUD && access.aud !== env.ACCESS_AUD)) {
    if (url.pathname.startsWith('/dashboard/api/')) {
      return adminJson(
        { error: 'This dashboard is protected by Cloudflare Access. Set up an Access application for /dashboard.' },
        403,
      );
    }

    return accessRequiredPage(url);
  }

  return answerAdmin(request, env, ctx, url, access);
}

async function answerAdmin(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  url: URL,
  access: CloudflareAccessContext,
): Promise<Response> {
  try {
    return await routeAdmin(request, env, ctx, url, access);
  } catch (err) {
    console.error(err);
    reportError(err, 'dashboard request');
    return adminJson({ error: 'Internal error' }, 500);
  }
}

/** The MCP server for AI assistants. Off until the dashboard and this address are each tied to their own Access application. */
async function handleMcp(request: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  const { access } = ctx;
  // An assistant that can open the dashboard could also remove sites. Without ACCESS_AUD, that cannot be ruled out.
  if (!env.MCP_ACCESS_AUD || !env.ACCESS_AUD || env.MCP_ACCESS_AUD === env.ACCESS_AUD) {
    return adminJson({ error: 'The MCP server is off. See docs/mcp.md.' }, 404);
  }

  if (access?.aud !== env.MCP_ACCESS_AUD) {
    return adminJson({ error: 'Cloudflare Access does not protect /mcp, or MCP_ACCESS_AUD has the wrong tag.' }, 403);
  }

  // Assistants send no Origin. A browser does, and another website must not use the login of the owner.
  if (![null, url.origin].includes(request.headers.get('Origin'))) {
    return adminJson({ error: 'Origin not allowed' }, 403);
  }

  try {
    const response = await serveMcp(request, env.REPORT_TIME_ZONE || 'UTC', (path, body) => {
      const target = new URL(path, url);
      const call =
        body === undefined
          ? new Request(target)
          : new Request(target, { method: 'POST', headers: { Origin: url.origin }, body: JSON.stringify(body) });
      return answerAdmin(call, env, ctx, target, access);
    });
    for (const [name, value] of Object.entries(ADMIN_HEADERS)) {
      response.headers.set(name, value);
    }

    return response;
  } catch (err) {
    console.error(err);
    reportError(err, 'MCP request');
    return adminJson({ error: 'Internal error' }, 500);
  }
}

function isAdminPath(pathname: string): boolean {
  return pathname === '/dashboard' || pathname.startsWith('/dashboard/');
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/') {
      return new Response(null, { status: 302, headers: { ...ADMIN_HEADERS, Location: '/dashboard' } });
    }

    if (isAdminPath(url.pathname)) {
      return handleAdmin(request, env, ctx, url);
    }

    if (url.pathname === '/mcp' || url.pathname.startsWith('/mcp/')) {
      return handleMcp(request, env, ctx, url);
    }

    return handlePublic(request, env, ctx, url);
  },

  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    if (env.BACKUPS && controller.cron === BACKUP_CRON) {
      await runBackup(env);
      return;
    }

    await sendDueEmails(env);
  },
} satisfies ExportedHandler<Env>;
