import type { DeviceType, SourceGroup } from './types';

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

interface KnownReferrer {
  name: string;
  group: SourceGroup;
  test: (host: string) => boolean;
}

function domains(...list: string[]): (host: string) => boolean {
  return (host) => list.some((d) => host === d || host.endsWith(`.${d}`));
}

// Order matters: Google products that are not search must come before Google search.
const KNOWN_REFERRERS: KnownReferrer[] = [
  { name: 'ChatGPT', group: 'ai', test: domains('chatgpt.com', 'chat.openai.com') },
  { name: 'Perplexity', group: 'ai', test: domains('perplexity.ai') },
  { name: 'Claude', group: 'ai', test: domains('claude.ai') },
  { name: 'Gemini', group: 'ai', test: domains('gemini.google.com') },
  { name: 'Copilot', group: 'ai', test: domains('copilot.microsoft.com') },
  { name: 'Gmail', group: 'other', test: domains('mail.google.com') },
  { name: 'Google', group: 'search', test: (host) => /(^|\.)google\.[a-z.]{2,8}$/.test(host) },
  { name: 'Bing', group: 'search', test: domains('bing.com') },
  { name: 'DuckDuckGo', group: 'search', test: domains('duckduckgo.com') },
  { name: 'Yahoo', group: 'search', test: domains('search.yahoo.com', 'yahoo.com') },
  { name: 'Baidu', group: 'search', test: domains('baidu.com') },
  { name: 'Yandex', group: 'search', test: (host) => /(^|\.)yandex\.[a-z.]{2,8}$/.test(host) },
  { name: 'Ecosia', group: 'search', test: domains('ecosia.org') },
  { name: 'Qwant', group: 'search', test: domains('qwant.com') },
  { name: 'Kagi', group: 'search', test: domains('kagi.com') },
  { name: 'Brave Search', group: 'search', test: domains('search.brave.com') },
  { name: 'Startpage', group: 'search', test: domains('startpage.com') },
  { name: 'X', group: 'social', test: domains('t.co', 'twitter.com', 'x.com') },
  { name: 'GitHub', group: 'social', test: domains('github.com') },
  { name: 'Reddit', group: 'social', test: domains('reddit.com', 'redd.it') },
  { name: 'Hacker News', group: 'social', test: domains('news.ycombinator.com') },
  { name: 'Lobsters', group: 'social', test: domains('lobste.rs') },
  { name: 'LinkedIn', group: 'social', test: domains('linkedin.com', 'lnkd.in') },
  { name: 'Facebook', group: 'social', test: domains('facebook.com', 'fb.me') },
  { name: 'Instagram', group: 'social', test: domains('instagram.com') },
  { name: 'Threads', group: 'social', test: domains('threads.net') },
  { name: 'Bluesky', group: 'social', test: domains('bsky.app') },
  { name: 'YouTube', group: 'social', test: domains('youtube.com', 'youtu.be') },
  { name: 'DEV', group: 'social', test: domains('dev.to') },
  { name: 'Medium', group: 'social', test: domains('medium.com') },
  { name: 'Mastodon', group: 'social', test: (host) => host === 'mastodon.social' || host.includes('mastodon.') },
];

function stripWww(host: string): string {
  return host.toLowerCase().replace(/^www\./, '');
}

function findKnownReferrer(host: string): KnownReferrer | undefined {
  return KNOWN_REFERRERS.find((entry) => entry.test(host));
}

/**
 * Classifies a client-provided document.referrer by its exact host. Only the host is kept.
 */
export function classifyReferrer(
  rawReferrer: string | undefined | null,
  siteDomain: string
): { host: string; group: SourceGroup } {
  if (!rawReferrer || typeof rawReferrer !== 'string' || rawReferrer.trim() === '') {
    return { host: 'direct', group: 'direct' };
  }

  let host: string;
  try {
    host = stripWww(new URL(rawReferrer.trim()).hostname);
  } catch {
    return { host: 'other', group: 'other' };
  }

  if (!host) {
    return { host: 'other', group: 'other' };
  }

  if (host === stripWww(siteDomain)) {
    return { host: 'internal', group: 'internal' };
  }

  const known = findKnownReferrer(host);
  if (known) {
    return { host, group: known.group };
  }

  return { host, group: 'other' };
}

/**
 * Friendly name for a stored referrer host, so old rows (hosts) and new rows group together.
 */
export function referrerName(host: string): string {
  const known = findKnownReferrer(stripWww(host));
  if (known) {
    return known.name;
  }

  return host;
}

export function parseUserAgent(uaString: string | null): {
  browser: string;
  os: string;
  device: DeviceType;
} {
  const ua = uaString || '';

  let device: DeviceType = 'desktop';
  if (/ipad|tablet|playbook|silk/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) {
    device = 'tablet';
  } else if (/mobi|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(ua)) {
    device = 'mobile';
  }

  let os = 'Other';
  if (/iphone|ipad|ipod/i.test(ua)) {
    os = 'iOS';
  } else if (/android/i.test(ua)) {
    os = 'Android';
  } else if (/windows nt/i.test(ua)) {
    os = 'Windows';
  } else if (/cros/i.test(ua)) {
    os = 'ChromeOS';
  } else if (/macintosh|mac os x/i.test(ua)) {
    os = 'macOS';
  } else if (/linux/i.test(ua)) {
    os = 'Linux';
  }

  let browser = 'Other';
  if (/edg(e|a|ios)?\//i.test(ua)) {
    browser = 'Edge';
  } else if (/opr\/|opera/i.test(ua)) {
    browser = 'Opera';
  } else if (/samsungbrowser/i.test(ua)) {
    browser = 'Samsung Internet';
  } else if (/firefox|fxios/i.test(ua)) {
    browser = 'Firefox';
  } else if (/chrome|crios|chromium/i.test(ua)) {
    browser = 'Chrome';
  } else if (/safari/i.test(ua)) {
    browser = 'Safari';
  }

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
