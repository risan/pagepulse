import type { DeviceType, SourceGroup } from './types';

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

// Known Search Engine host patterns
const SEARCH_PATTERNS: RegExp[] = [
  /google\./i,
  /bing\./i,
  /duckduckgo\./i,
  /yahoo\./i,
  /baidu\./i,
  /yandex\./i,
  /ecosia\./i,
  /qwant\./i,
  /kagi\./i,
  /brave\./i,
];

// Known Social Network host patterns
const SOCIAL_PATTERNS: RegExp[] = [
  /t\.co|twitter\.com|x\.com/i,
  /github\.com/i,
  /reddit\.com|redd\.it/i,
  /linkedin\.com/i,
  /facebook\.com|fb\.me/i,
  /instagram\.com/i,
  /news\.ycombinator\.com/i,
  /lobste\.rs/i,
  /mastodon|threads\.net|bsky\.app/i,
  /youtube\.com/i,
];

/**
 * Parses and normalizes incoming client-provided document.referrer.
 * Strips queries, fragments, and sensitive paths.
 */
export function normalizeReferrer(
  rawReferrer: string | undefined,
  currentSiteDomain: string
): { host: string; group: SourceGroup } {
  if (!rawReferrer || typeof rawReferrer !== 'string' || rawReferrer.trim() === '') {
    return { host: 'direct', group: 'direct' };
  }

  try {
    const url = new URL(rawReferrer);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');

    // Check if internal navigation within the same site
    if (host === currentSiteDomain || host.endsWith(`.${currentSiteDomain}`)) {
      return { host: 'internal', group: 'internal' };
    }

    // Classify search engines
    for (const pat of SEARCH_PATTERNS) {
      if (pat.test(host)) {
        return { host, group: 'search' };
      }
    }

    // Classify social platforms
    for (const pat of SOCIAL_PATTERNS) {
      if (pat.test(host)) {
        return { host, group: 'social' };
      }
    }

    return { host, group: 'other' };
  } catch {
    return { host: 'other', group: 'other' };
  }
}

/**
 * Lightweight User-Agent parser to categorize browser, OS, and device without heavy npm dependencies.
 */
export function parseUserAgent(uaString: string | null): {
  browser: string;
  os: string;
  device: DeviceType;
} {
  const ua = uaString || '';

  // 1. Device category
  let device: DeviceType = 'desktop';
  if (/tablet|ipad|playbook|silk/i.test(ua)) {
    device = 'tablet';
  } else if (/mobile|iphone|ipod|android.*mobile|blackberry|iemobile|opera mini/i.test(ua)) {
    device = 'mobile';
  }

  // 2. Operating System
  let os = 'Other';
  if (/macintosh|mac os x/i.test(ua)) os = 'macOS';
  else if (/windows nt/i.test(ua)) os = 'Windows';
  else if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/linux/i.test(ua)) os = 'Linux';
  else if (/cros/i.test(ua)) os = 'ChromeOS';

  // 3. Browser
  let browser = 'Other';
  if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/chrome|crios/i.test(ua) && !/opr|opera|brave/i.test(ua)) browser = 'Chrome';
  else if (/safari/i.test(ua) && !/chrome|crios|android/i.test(ua)) browser = 'Safari';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/opr|opera/i.test(ua)) browser = 'Opera';

  return { browser, os, device };
}

/**
 * Detect automated crawlers, scrapers, headless browsers, or browser link prefetchers.
 */
export function isBotOrPrefetch(request: Request): boolean {
  const ua = request.headers.get('User-Agent') || '';
  const purpose = request.headers.get('Purpose') || request.headers.get('Sec-Purpose') || '';
  if (purpose.toLowerCase() === 'prefetch') return true;

  const botRegex =
    /bot|crawler|spider|crawling|facebookexternalhit|slurp|bingbot|googlebot|duckduckbot|baiduspider|yandex|semrush|ahrefs|sogou|bytespider|exabot|ia_archiver|mj12bot|petalbot|headlesschrome|python-requests|curl|wget|go-http-client/i;

  return botRegex.test(ua);
}

/**
 * In-memory IP rate limiter to protect public write endpoints against billable write abuse.
 */
const ipLimits = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(ip: string, maxRequestsPerMinute: number = 60): boolean {
  const now = Date.now();

  // Opportunistically clean up expired entries when map grows
  if (ipLimits.size > 500) {
    for (const [key, item] of ipLimits.entries()) {
      if (now > item.resetAt) {
        ipLimits.delete(key);
      }
    }
  }

  const entry = ipLimits.get(ip);

  if (!entry || now > entry.resetAt) {
    ipLimits.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }

  if (entry.count >= maxRequestsPerMinute) {
    return false;
  }

  entry.count++;
  return true;
}
/**
 * Sanitize and enforce safe input bounds on client strings.
 */
export function sanitizeString(val: unknown, maxLen: number = 256): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function sanitizeSlug(val: unknown): string {
  const str = sanitizeString(val, 128);
  return str.replace(/[^a-zA-Z0-9_\-\/]/g, '').toLowerCase();
}
