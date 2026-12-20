import type { Env, IngestPayload } from './types';
import {
  CORS_HEADERS,
  checkRateLimit,
  isBotOrPrefetch,
  classifyReferrer,
  parseUserAgent,
  sanitizeSlug,
  sanitizeString,
} from './utils';
import {
  getAnalyticsBreakdown,
  getBatchPageStats,
  getPageStats,
  getRegisteredSites,
  isValidSite,
  recordLikeEvent,
  recordViewEvent,
} from './db';
import { renderDashboardHtml } from './dashboard';

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // 1. CORS Preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname;
    const clientIp = request.headers.get('CF-Connecting-IP') || '127.0.0.1';

    // 2. Health check
    if (path === '/api/v1/health') {
      return Response.json({ status: 'ok', time: new Date().toISOString() }, { headers: CORS_HEADERS });
    }

    // 3. Registered Sites
    if (request.method === 'GET' && path === '/api/v1/sites') {
      const sites = await getRegisteredSites(env.DB);
      return Response.json({ sites }, { headers: CORS_HEADERS });
    }

    // 3. Web Dashboard
    if (request.method === 'GET' && (path === '/' || path === '/dashboard')) {
      const site = url.searchParams.get('site') || env.DEFAULT_SITE || 'risanb.com';
      const period = url.searchParams.get('period') || '7d';
      return new Response(renderDashboardHtml(site, period), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }

    try {
      // 4. Ingest: Page View (handles both /api/v1/event and legacy /api/views)
      if (request.method === 'POST' && (path === '/api/v1/event' || path === '/api/views')) {
        // Rate limiting check
        if (!checkRateLimit(clientIp, 120)) {
          return Response.json({ error: 'Rate limit exceeded' }, { status: 429, headers: CORS_HEADERS });
        }

        const body = (await request.json().catch(() => ({}))) as IngestPayload;
        const site = sanitizeString(body.site || env.DEFAULT_SITE || 'risanb.com', 64);
        const slug = sanitizeSlug(body.slug);
        const pagePath = sanitizeString(body.path || `/${slug}/`, 256);

        if (!slug) {
          return Response.json({ error: 'Invalid or missing slug' }, { status: 400, headers: CORS_HEADERS });
        }

        if (!(await isValidSite(env.DB, site))) {
          return Response.json({ error: 'Unregistered site' }, { status: 400, headers: CORS_HEADERS });
        }

        // Filter out search bots and prefetchers without writing an event
        if (isBotOrPrefetch(request)) {
          const stats = await getPageStats(env.DB, site, slug);
          return Response.json(
            { ok: true, views: stats?.views ?? 0, likes: stats?.likes ?? 0, ignored: 'bot_or_prefetch' },
            { headers: CORS_HEADERS }
          );
        }

        // Edge metadata from request.cf
        const cf = (request as unknown as { cf?: IncomingRequestCfProperties }).cf;
        const country = cf?.country || null;
        const city = cf?.city || null;
        const region = cf?.region || null;
        const timezone = cf?.timezone || null;
        const colo = cf?.colo || null;

        // User Agent and Referrer parsing
        const { browser, os, device } = parseUserAgent(request.headers.get('User-Agent'));
        const { host: referrerHost, group: sourceGroup } = classifyReferrer(body.referrer, site);

        // Record in D1
        const result = await recordViewEvent(env.DB, {
          site,
          slug,
          path: pagePath,
          referrer: referrerHost,
          sourceGroup,
          country,
          city,
          region,
          timezone,
          colo,
          browser,
          os,
          device,
        });

        return Response.json({ ok: true, views: result.views, likes: result.likes }, { headers: CORS_HEADERS });
      }

      // 5. Ingest: Love/Like Reaction (handles both /api/v1/likes and legacy /api/likes)
      if (request.method === 'POST' && (path === '/api/v1/likes' || path === '/api/likes')) {
        if (!checkRateLimit(clientIp, 60)) {
          return Response.json({ error: 'Rate limit exceeded' }, { status: 429, headers: CORS_HEADERS });
        }

        const body = (await request.json().catch(() => ({}))) as IngestPayload;
        const site = sanitizeString(body.site || env.DEFAULT_SITE || 'risanb.com', 64);
        const slug = sanitizeSlug(body.slug);
        const pagePath = sanitizeString(body.path || `/${slug}/`, 256);
        const count = Math.min(Math.max(1, Number(body.count) || 1), 10); // clamp 1..10 per request
        if (!slug) {
          return Response.json({ error: 'Invalid or missing slug' }, { status: 400, headers: CORS_HEADERS });
        }

        if (!(await isValidSite(env.DB, site))) {
          return Response.json({ error: 'Unregistered site' }, { status: 400, headers: CORS_HEADERS });
        }

        const cf = (request as unknown as { cf?: IncomingRequestCfProperties }).cf;
        const { browser, os, device } = parseUserAgent(request.headers.get('User-Agent'));

        const result = await recordLikeEvent(env.DB, {
          site,
          slug,
          path: pagePath,
          count,
          country: cf?.country || null,
          city: cf?.city || null,
          region: cf?.region || null,
          timezone: cf?.timezone || null,
          colo: cf?.colo || null,
          browser,
          os,
          device,
        });

        return Response.json({ ok: true, views: result.views, likes: result.likes }, { headers: CORS_HEADERS });
      }

      // 6. Fast Single-Slug Stats (GET /api/v1/stats or legacy /api/stats)
      if (request.method === 'GET' && (path === '/api/v1/stats' || path === '/api/stats')) {
        const site = sanitizeString(url.searchParams.get('site') || env.DEFAULT_SITE || 'risanb.com', 64);
        const slug = sanitizeSlug(url.searchParams.get('slug'));

        if (!slug) {
          return Response.json({ error: 'Missing slug parameter' }, { status: 400, headers: CORS_HEADERS });
        }

        const stats = await getPageStats(env.DB, site, slug);
        return Response.json(
          {
            site,
            slug,
            views: stats?.views ?? 0,
            likes: stats?.likes ?? 0,
          },
          { headers: CORS_HEADERS }
        );
      }

      // 7. Batch Stats for List Pages (GET /api/v1/stats/batch?site=...&slugs=a,b,c)
      if (request.method === 'GET' && path === '/api/v1/stats/batch') {
        const site = sanitizeString(url.searchParams.get('site') || env.DEFAULT_SITE || 'risanb.com', 64);
        const rawSlugs = url.searchParams.get('slugs') || '';
        const slugs = rawSlugs.split(',').map((s) => sanitizeSlug(s)).filter(Boolean).slice(0, 50);

        const stats = await getBatchPageStats(env.DB, site, slugs);
        return Response.json({ site, stats }, { headers: CORS_HEADERS });
      }

      // 8. Analytics Breakdown Query (GET /api/v1/analytics/breakdown)
      if (request.method === 'GET' && path === '/api/v1/analytics/breakdown') {
        // 1. Check Cloudflare Access (Zero Trust) header first
        const cfAccessEmail = request.headers.get('Cf-Access-Authenticated-User-Email');
        const hasCfAccess = !!cfAccessEmail;

        if (!hasCfAccess) {
          // 2. Fall back to ADMIN_TOKEN authentication: FAIL-CLOSED
          const adminToken = env.ADMIN_TOKEN;
          if (!adminToken) {
            return Response.json(
              { error: 'ADMIN_TOKEN secret not configured on Worker. Set it under Worker Settings -> Variables & Secrets.' },
              { status: 503, headers: CORS_HEADERS }
            );
          }
          const authHeader = request.headers.get('Authorization') || '';
          const token = authHeader.replace(/^Bearer\s+/i, '').trim();
          if (token !== adminToken) {
            return Response.json({ error: 'Unauthorized' }, { status: 401, headers: CORS_HEADERS });
          }
        }
        const site = sanitizeString(url.searchParams.get('site') || env.DEFAULT_SITE || 'risanb.com', 64);
        const period = url.searchParams.get('period') || '7d';

        const breakdown = await getAnalyticsBreakdown(env.DB, site, period);
        return Response.json(breakdown, { headers: CORS_HEADERS });
      }

      return new Response('Not Found', { status: 404, headers: CORS_HEADERS });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return Response.json({ error: message }, { status: 500, headers: CORS_HEADERS });
    }
  },
};
