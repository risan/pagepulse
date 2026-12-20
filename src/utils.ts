import type { DeviceType, Granularity, Period, SourceGroup } from './types';

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

interface KnownReferrer {
  name: string;
  group: SourceGroup;
  test: (host: string) => boolean;
}

function domains(...list: string[]): (host: string) => boolean {
  return (host) => list.some((d) => host === d || host.endsWith(`.${d}`));
}

// Search engines match only their bare host (google.de, not docs.google.com), so other
// products on the same domain never count as search.
const MASTODON_INSTANCES = ['mastodon.social', 'mastodon.online', 'mstdn.social'];

// Order matters: an entry above wins over a broader one below.
const KNOWN_REFERRERS: KnownReferrer[] = [
  { name: 'ChatGPT', group: 'ai', test: domains('chatgpt.com', 'chat.openai.com') },
  { name: 'Perplexity', group: 'ai', test: domains('perplexity.ai') },
  { name: 'Claude', group: 'ai', test: domains('claude.ai') },
  { name: 'Gemini', group: 'ai', test: domains('gemini.google.com') },
  { name: 'Copilot', group: 'ai', test: domains('copilot.microsoft.com') },
  { name: 'Gmail', group: 'other', test: domains('mail.google.com') },
  { name: 'Google News', group: 'other', test: domains('news.google.com') },
  { name: 'Yahoo Mail', group: 'other', test: domains('mail.yahoo.com') },
  { name: 'Google', group: 'search', test: (host) => /^google\.[a-z.]{2,8}$/.test(host) },
  { name: 'Bing', group: 'search', test: domains('bing.com') },
  { name: 'DuckDuckGo', group: 'search', test: domains('duckduckgo.com') },
  { name: 'Yahoo', group: 'search', test: (host) => host === 'yahoo.com' || domains('search.yahoo.com')(host) },
  { name: 'Baidu', group: 'search', test: domains('baidu.com') },
  { name: 'Yandex', group: 'search', test: (host) => /^yandex\.[a-z.]{2,8}$/.test(host) },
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
  {
    name: 'Mastodon',
    group: 'social',
    test: (host) => MASTODON_INSTANCES.includes(host) || host.split('.')[0] === 'mastodon',
  },
];

export const CHANNEL_LABELS: Record<SourceGroup, string> = {
  direct: 'Direct',
  internal: 'Internal',
  search: 'Search',
  social: 'Social',
  ai: 'AI assistants',
  campaign: 'Campaigns',
  other: 'Other websites',
};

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
  rawReferrer: unknown,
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
  if (purpose.toLowerCase().includes('prefetch')) {
    return true;
  }

  const botRegex =
    /bot|crawler|spider|crawling|facebookexternalhit|slurp|bingbot|googlebot|duckduckbot|baiduspider|yandex|semrush|ahrefs|sogou|bytespider|exabot|ia_archiver|mj12bot|petalbot|headless|lighthouse|pingdom|uptimerobot|vercel-screenshot|preview|python-requests|curl|wget|go-http-client/i;

  return botRegex.test(ua);
}

export function sanitizeString(val: unknown, maxLen: number = 256): string {
  if (typeof val !== 'string') {
    return '';
  }

  return val.trim().slice(0, maxLen);
}

export function sanitizeSlug(val: unknown): string {
  const str = sanitizeString(val, 128);
  return str.replace(/[^a-zA-Z0-9_\-\/]/g, '').toLowerCase();
}

/**
 * A page path: must start with "/", loses its query and fragment, control characters, and is cut to 256.
 */
export function sanitizePath(val: unknown): string | null {
  if (typeof val !== 'string') {
    return null;
  }

  const path = val
    .trim()
    .split(/[?#]/)[0]
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .slice(0, 256);
  if (!path.startsWith('/')) {
    return null;
  }

  return path;
}

export function slugFromPath(path: string): string {
  const trimmed = path.replace(/^\/+|\/+$/g, '');
  return sanitizeSlug(trimmed === '' ? 'index' : trimmed);
}

export interface PageParam {
  slug: string;
  path: string | null;
}

/**
 * Parses a ?page= filter value, accepting either a stored slug or a pasted path/URL.
 */
export function parsePageParam(raw: string | null): PageParam | null {
  if (typeof raw !== 'string') {
    return null;
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  let candidate = trimmed;
  let wasUrl = false;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      candidate = new URL(trimmed).pathname;
      wasUrl = true;
    } catch {
      return null;
    }
  }

  const cleaned = candidate
    .split(/[?#]/)[0]
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .slice(0, 256);

  if (wasUrl || cleaned.startsWith('/')) {
    const normalizedPath = `/${cleaned.replace(/^\/+/, '')}`;
    const slug = slugFromPath(normalizedPath);
    return slug ? { slug, path: normalizedPath } : null;
  }

  const slug = sanitizeSlug(cleaned).replace(/^\/+|\/+$/g, '');
  return slug ? { slug, path: null } : null;
}

export function sanitizeUtm(val: unknown): string | null {
  const str = sanitizeString(val, 64).toLowerCase();
  return str === '' ? null : str;
}

export function originMatchesDomain(origin: string | null, domain: string): boolean {
  if (!origin) {
    return false;
  }

  try {
    return stripWww(new URL(origin).hostname) === stripWww(domain);
  } catch {
    return false;
  }
}

// Real payloads are well under 2 KB; anything bigger is not worth reading.
const MAX_BODY_BYTES = 8 * 1024;

export type JsonBody = { body: Record<string, unknown> } | { error: 'invalid' | 'too_large' };

/**
 * Reads the body as text, but stops as soon as it passes the limit, whatever Content-Length
 * claims. Returns null when the body is too large.
 */
async function readCappedText(request: Request, maxBytes: number): Promise<string | null> {
  const declared = Number(request.headers.get('Content-Length'));
  if (declared > maxBytes) {
    return null;
  }

  if (!request.body) {
    return '';
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }

    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder().decode(bytes);
}

/**
 * Reads a POST body as JSON whatever its Content-Type: the tracker sends text/plain to avoid
 * a CORS preflight, and sendBeacon sends a plain string.
 */
export async function readJsonBody(request: Request): Promise<JsonBody> {
  let text: string | null;
  try {
    text = await readCappedText(request, MAX_BODY_BYTES);
  } catch {
    // The stream failed, usually because the client hung up: treat it as a bad body.
    return { error: 'invalid' };
  }

  if (text === null) {
    return { error: 'too_large' };
  }

  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { body: parsed as Record<string, unknown> };
    }

    return { error: 'invalid' };
  } catch {
    return { error: 'invalid' };
  }
}

export function utcDay(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export async function hashVisitor(salt: string, site: string, ip: string, userAgent: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}|${site}|${ip}|${userAgent}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 16);
}

export function randomHex(bytes: number): string {
  const values = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(values, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const PERIODS: readonly Period[] = ['24h', '7d', '30d', '90d', '12mo'];

/**
 * Missing → 7d; legacy "1d" → 24h; anything outside the allowlist → null.
 */
export function parsePeriod(raw: string | null): Period | null {
  if (raw === null || raw === '') {
    return '7d';
  }

  if (raw === '1d') {
    return '24h';
  }

  return PERIODS.find((period) => period === raw) ?? null;
}

const DOMAIN_PATTERN = /^(?=.{1,253}$)([a-z0-9](-?[a-z0-9])*\.)+[a-z]{2,63}$/;

/**
 * Lowercases and strips the scheme, path, and leading "www." from a domain the owner typed.
 */
export function normalizeDomain(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }

  const domain = raw
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .split(/[/?#]/)[0]
    .replace(/^www\./, '');
  if (!DOMAIN_PATTERN.test(domain)) {
    return null;
  }

  return domain;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

const MIN_TZ_OFFSET_MINUTES = -720;
const MAX_TZ_OFFSET_MINUTES = 840;

/**
 * Minutes east of UTC. Missing → 0; anything but an integer in [-720, 840] → null.
 */
export function parseTzOffset(raw: string | null): number | null {
  if (raw === null || raw === '') {
    return 0;
  }

  if (!/^-?\d+$/.test(raw)) {
    return null;
  }

  const minutes = Number(raw);
  if (minutes < MIN_TZ_OFFSET_MINUTES || minutes > MAX_TZ_OFFSET_MINUTES) {
    return null;
  }

  // Turns "-0" into 0.
  return minutes + 0;
}

export interface PeriodWindow {
  granularity: Granularity;
  from: Date;
  end: Date;
  previousFrom: Date;
  buckets: string[];
  previousBuckets: string[];
}

export function bucketLabel(date: Date, granularity: Granularity): string {
  const iso = date.toISOString();
  if (granularity === 'hour') {
    return `${iso.slice(0, 10)} ${iso.slice(11, 13)}:00`;
  }

  if (granularity === 'month') {
    return iso.slice(0, 7);
  }

  return iso.slice(0, 10);
}

/**
 * The reporting window, aligned to whole buckets and ending with the current one, plus the
 * same-length window just before it. Buckets are in the viewer's local time: boundaries are
 * built on a clock shifted by the offset, then shifted back to real UTC instants.
 */
export function periodWindow(period: Period, now: Date, tzOffsetMinutes: number = 0): PeriodWindow {
  const offsetMs = tzOffsetMinutes * MINUTE_MS;
  const local = new Date(now.getTime() + offsetMs);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const d = local.getUTCDate();

  let granularity: Granularity;
  let from: Date;
  let end: Date;
  let previousFrom: Date;
  let next: (date: Date) => Date;

  if (period === '24h') {
    granularity = 'hour';
    end = new Date(Date.UTC(y, m, d, local.getUTCHours() + 1));
    from = new Date(end.getTime() - 24 * HOUR_MS);
    previousFrom = new Date(from.getTime() - 24 * HOUR_MS);
    next = (date) => new Date(date.getTime() + HOUR_MS);
  } else if (period === '12mo') {
    granularity = 'month';
    end = new Date(Date.UTC(y, m + 1, 1));
    from = new Date(Date.UTC(y, m - 11, 1));
    previousFrom = new Date(Date.UTC(y, m - 23, 1));
    next = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
  } else {
    const days = Number.parseInt(period, 10);
    granularity = 'day';
    end = new Date(Date.UTC(y, m, d + 1));
    from = new Date(Date.UTC(y, m, d + 1 - days));
    previousFrom = new Date(Date.UTC(y, m, d + 1 - 2 * days));
    next = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1));
  }

  const labels = (start: Date, stop: Date): string[] => {
    const result: string[] = [];
    for (let cursor = start; cursor < stop; cursor = next(cursor)) {
      result.push(bucketLabel(cursor, granularity));
    }

    return result;
  };

  const toUtc = (date: Date) => new Date(date.getTime() - offsetMs);

  return {
    granularity,
    from: toUtc(from),
    end: toUtc(end),
    previousFrom: toUtc(previousFrom),
    buckets: labels(from, end),
    previousBuckets: labels(previousFrom, from),
  };
}

/**
 * The format SQLite's datetime('now') writes, so stored rows compare as strings.
 */
export function sqlDateTime(date: Date): string {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}
