import { DAY_MS, HOUR_MS, type ReportDates } from './report-dates';
import type { DeviceType, Granularity, Period, SourceGroup } from './types';

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export interface KnownReferrer {
  name: string;
  group: SourceGroup;
  matcher: ReferrerHostMatcher;
}

export interface ReferrerHostMatcher {
  exact: string[];
  domains: string[];
  prefixes: string[];
  countryRoots: string[];
}

interface FilterParseResult<T> {
  value: T | null;
  valid: boolean;
}

function hostMatcher(matcher: Partial<ReferrerHostMatcher> = {}): ReferrerHostMatcher {
  return {
    exact: matcher.exact ?? [],
    domains: matcher.domains ?? [],
    prefixes: matcher.prefixes ?? [],
    countryRoots: matcher.countryRoots ?? [],
  };
}

// Search engines match only their bare host (google.de, not docs.google.com), so other
// products on the same domain never count as search.
const MASTODON_INSTANCES = ['mastodon.social', 'mastodon.online', 'mstdn.social'];

// Order matters: an entry above wins over a broader one below. Exact names starting with "com."
// are Android apps, which send android-app://<package> as the referrer.
const KNOWN_REFERRERS: KnownReferrer[] = [
  { name: 'ChatGPT', group: 'ai', matcher: hostMatcher({ exact: ['com.openai.chatgpt'], domains: ['chatgpt.com', 'chat.openai.com'] }) },
  { name: 'Perplexity', group: 'ai', matcher: hostMatcher({ domains: ['perplexity.ai'] }) },
  { name: 'Claude', group: 'ai', matcher: hostMatcher({ domains: ['claude.ai'] }) },
  { name: 'Gemini', group: 'ai', matcher: hostMatcher({ domains: ['gemini.google.com'] }) },
  { name: 'Copilot', group: 'ai', matcher: hostMatcher({ domains: ['copilot.microsoft.com', 'copilot.com'] }) },
  { name: 'Grok', group: 'ai', matcher: hostMatcher({ domains: ['grok.com'] }) },
  { name: 'DeepSeek', group: 'ai', matcher: hostMatcher({ domains: ['deepseek.com'] }) },
  { name: 'Mistral', group: 'ai', matcher: hostMatcher({ domains: ['chat.mistral.ai'] }) },
  { name: 'Meta AI', group: 'ai', matcher: hostMatcher({ domains: ['meta.ai'] }) },
  { name: 'NotebookLM', group: 'ai', matcher: hostMatcher({ domains: ['notebooklm.google.com'] }) },
  { name: 'Gmail', group: 'other', matcher: hostMatcher({ exact: ['com.google.android.gm'], domains: ['mail.google.com'] }) },
  { name: 'Google News', group: 'other', matcher: hostMatcher({ domains: ['news.google.com'] }) },
  { name: 'Yahoo Mail', group: 'other', matcher: hostMatcher({ domains: ['mail.yahoo.com'] }) },
  { name: 'Google', group: 'search', matcher: hostMatcher({ exact: ['com.google.android.googlequicksearchbox'], countryRoots: ['google'] }) },
  { name: 'Bing', group: 'search', matcher: hostMatcher({ domains: ['bing.com'] }) },
  { name: 'DuckDuckGo', group: 'search', matcher: hostMatcher({ domains: ['duckduckgo.com'] }) },
  { name: 'Yahoo', group: 'search', matcher: hostMatcher({ exact: ['yahoo.com'], domains: ['search.yahoo.com'] }) },
  { name: 'Baidu', group: 'search', matcher: hostMatcher({ domains: ['baidu.com'] }) },
  { name: 'Yandex', group: 'search', matcher: hostMatcher({ exact: ['ya.ru'], countryRoots: ['yandex'] }) },
  { name: 'Ecosia', group: 'search', matcher: hostMatcher({ domains: ['ecosia.org'] }) },
  { name: 'Qwant', group: 'search', matcher: hostMatcher({ domains: ['qwant.com'] }) },
  { name: 'Kagi', group: 'search', matcher: hostMatcher({ domains: ['kagi.com'] }) },
  { name: 'Brave Search', group: 'search', matcher: hostMatcher({ domains: ['search.brave.com'] }) },
  { name: 'Startpage', group: 'search', matcher: hostMatcher({ domains: ['startpage.com'] }) },
  { name: 'X', group: 'social', matcher: hostMatcher({ exact: ['com.twitter.android'], domains: ['t.co', 'twitter.com', 'x.com'] }) },
  { name: 'GitHub', group: 'social', matcher: hostMatcher({ domains: ['github.com'] }) },
  { name: 'Reddit', group: 'social', matcher: hostMatcher({ exact: ['com.reddit.frontpage'], domains: ['reddit.com', 'redd.it'] }) },
  { name: 'Hacker News', group: 'social', matcher: hostMatcher({ domains: ['news.ycombinator.com'] }) },
  { name: 'Lobsters', group: 'social', matcher: hostMatcher({ domains: ['lobste.rs'] }) },
  { name: 'LinkedIn', group: 'social', matcher: hostMatcher({ exact: ['com.linkedin.android'], domains: ['linkedin.com', 'lnkd.in'] }) },
  { name: 'Facebook', group: 'social', matcher: hostMatcher({ exact: ['com.facebook.katana', 'com.facebook.lite'], domains: ['facebook.com', 'fb.me'] }) },
  { name: 'Instagram', group: 'social', matcher: hostMatcher({ exact: ['com.instagram.android'], domains: ['instagram.com'] }) },
  { name: 'Threads', group: 'social', matcher: hostMatcher({ exact: ['com.instagram.barcelona'], domains: ['threads.net', 'threads.com'] }) },
  { name: 'Bluesky', group: 'social', matcher: hostMatcher({ domains: ['bsky.app'] }) },
  { name: 'YouTube', group: 'social', matcher: hostMatcher({ exact: ['com.google.android.youtube'], domains: ['youtube.com', 'youtu.be'] }) },
  { name: 'DEV', group: 'social', matcher: hostMatcher({ domains: ['dev.to'] }) },
  { name: 'Medium', group: 'social', matcher: hostMatcher({ domains: ['medium.com'] }) },
  { name: 'daily.dev', group: 'social', matcher: hostMatcher({ domains: ['daily.dev'] }) },
  { name: 'Substack', group: 'social', matcher: hostMatcher({ domains: ['substack.com'] }) },
  { name: 'Hashnode', group: 'social', matcher: hostMatcher({ domains: ['hashnode.dev'] }) },
  { name: 'Mastodon', group: 'social', matcher: hostMatcher({ exact: MASTODON_INSTANCES, prefixes: ['mastodon'] }) },
];

const SOURCE_GROUPS: readonly SourceGroup[] = ['direct', 'internal', 'search', 'social', 'ai', 'campaign', 'other'];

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
  return KNOWN_REFERRERS.find((entry) => matchesReferrerHost(host, entry.matcher));
}

function matchesReferrerHost(host: string, matcher: ReferrerHostMatcher): boolean {
  return (
    matcher.exact.includes(host) ||
    matcher.domains.some((domain) => host === domain || host.endsWith(`.${domain}`)) ||
    matcher.prefixes.some((prefix) => host === prefix || host.startsWith(`${prefix}.`)) ||
    matcher.countryRoots.some((root) => new RegExp(`^${root}\\.[a-z.]{2,8}$`).test(host))
  );
}

function copyReferrerHostMatcher(matcher: ReferrerHostMatcher): ReferrerHostMatcher {
  return {
    exact: [...matcher.exact],
    domains: [...matcher.domains],
    prefixes: [...matcher.prefixes],
    countryRoots: [...matcher.countryRoots],
  };
}

export function knownReferrerGroupMatchers(names?: readonly string[]): KnownReferrer[] {
  return KNOWN_REFERRERS.filter((entry) => names === undefined || names.includes(entry.name)).map((entry) => ({
    name: entry.name,
    group: entry.group,
    matcher: copyReferrerHostMatcher(entry.matcher),
  }));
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

/**
 * The channel for a tagged link that sent no referrer. AI assistants add their own host as
 * utm_source to the links they show, so those are not the site owner's campaigns.
 */
export function taggedSourceGroup(utmSource: string): SourceGroup {
  const host = stripWww(utmSource);
  return isNormalizedReferrerHost(host) && findKnownReferrer(host)?.group === 'ai' ? 'ai' : 'campaign';
}

function isNormalizedReferrerHost(host: string): boolean {
  if (host.length === 0 || host.length > 253 || host !== host.toLowerCase() || host.startsWith('www.')) {
    return false;
  }

  if (/^\[[0-9a-f:.]+\]$/.test(host)) {
    return true;
  }

  return host.split('.').every((label) => {
    return (
      label.length > 0 &&
      label.length <= 63 &&
      /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label)
    );
  });
}

function normalizeCampaignReferrer(name: string, allowUrl: boolean): string | null {
  if (name.length > 64 || /[\u0000-\u001f\u007f-\u009f]/.test(name)) {
    return null;
  }

  const looksLikeUrl =
    /^[a-z][a-z0-9+.-]*:\/\//i.test(name) ||
    name.startsWith('//') ||
    /^www\./i.test(name) ||
    /^(?:[a-z0-9-]+\.)+[a-z0-9-]+\//i.test(name);
  if (!allowUrl && looksLikeUrl) {
    return null;
  }

  return sanitizeUtm(name);
}

export function parseChannelFilter(raw: string | null): FilterParseResult<SourceGroup> {
  if (raw === null || raw === '') {
    return { value: null, valid: true };
  }

  if (!SOURCE_GROUPS.includes(raw as SourceGroup)) {
    return { value: null, valid: false };
  }

  return { value: raw as SourceGroup, valid: true };
}

export function parseReferrerFilter(
  raw: string | null,
  channel: SourceGroup | null = null
): FilterParseResult<string> {
  if (raw === null || raw === '') {
    return { value: null, valid: true };
  }

  const name = raw.trim();
  if (name.length === 0 || /[\u0000-\u001f\u007f-\u009f]/.test(name)) {
    return { value: null, valid: false };
  }

  if (referrerHostMatcher(name)) {
    return { value: name, valid: true };
  }

  if (channel === 'campaign') {
    const campaignSource = normalizeCampaignReferrer(name, true);
    if (campaignSource === null) {
      return { value: null, valid: false };
    }

    return { value: campaignSource, valid: true };
  }

  if (name === 'Direct') {
    return { value: null, valid: false };
  }

  if (isNormalizedReferrerHost(name) && referrerName(name) !== name) {
    return { value: null, valid: false };
  }

  const campaignSource = normalizeCampaignReferrer(name, false);
  if (campaignSource !== null) {
    return { value: campaignSource, valid: true };
  }

  return { value: null, valid: false };
}

export function referrerHostMatcher(name: string): ReferrerHostMatcher | null {
  const known = KNOWN_REFERRERS.find((entry) => entry.name === name);
  if (known) {
    return copyReferrerHostMatcher(known.matcher);
  }

  if (!isNormalizedReferrerHost(name) || referrerName(name) !== name) {
    return null;
  }

  return { exact: [name], domains: [], prefixes: [], countryRoots: [] };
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
  } else if (/\bcros\b/i.test(ua)) {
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

  // Cubot is a phone brand: "(Linux; Android 13; CUBOT P80)".
  const botRegex =
    /(?<!android[^)]*; cu)bot|crawler|spider|crawling|facebookexternalhit|slurp|bingbot|googlebot|duckduckbot|baiduspider|yandex|semrush|ahrefs|sogou|bytespider|exabot|ia_archiver|mj12bot|petalbot|headless|lighthouse|pingdom|uptimerobot|vercel-screenshot|preview|python-requests|curl|wget|go-http-client/i;

  // Many crawlers use the name of a real browser, and add "(compatible; <name>)" or an address for
  // questions. Of the real browsers, only old ones such as Internet Explorer say "compatible".
  const declaredRegex = /compatible;(?! ?msie)|\+https?:/i;
  // Crawlers that can come without either. Whole names only: "-user/" alone can be a part of an app's name.
  const namedRegex =
    /\b(googleother|google-inspectiontool|google-read-aloud|google favicon|(apis|duplexweb|mediapartners)-google|meta-(externalagent|externalfetcher|webindexer)|(chatgpt|claude|mistralai|perplexity)-user)\b/i;

  return [botRegex, declaredRegex, namedRegex].some((regex) => regex.test(ua));
}

export function sanitizeString(val: unknown, maxLen: number = 256): string {
  if (typeof val !== 'string') {
    return '';
  }

  // The cut can leave a space at the end.
  return val.trim().slice(0, maxLen).trim();
}

const NON_ASCII = /[^\u0000-\u007f]+/g;
const ESCAPED_IN_PATHS = /(?:[^\u0000-\u007f]|[ "<>{}^`])+/g;

/**
 * The stored page ID. Changing what this returns for an address moves that page to a new counter.
 * Percent signs are dropped, so "%E6%97%A5" and "日" both give "e697a5". Commas and colons are
 * dropped because the batch route splits on commas and the dashboard uses the prefix "slug:".
 */
export function sanitizeSlug(val: unknown): string {
  if (typeof val !== 'string') {
    return '';
  }

  // Lowercase first: the tracker reads counters with the lowercased slug, and "Ж" and "ж" escape
  // differently. Cut before dropping characters, as the IDs stored so far were.
  return val
    .trim()
    .toLowerCase()
    .toWellFormed()
    .replace(NON_ASCII, encodeURIComponent)
    .slice(0, 128)
    .replace(/[^a-zA-Z0-9_\-\/.~+@!$&'()*;=]/g, '')
    .toLowerCase();
}

/**
 * Gives a path the form browsers send: without query, fragment and control characters, and escaped.
 * Escaping comes before the cut, so a raw path and its escaped form always end up the same.
 */
function cleanPath(raw: string): string {
  return raw
    .replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, '')
    .split(/[?#]/)[0]
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .toWellFormed()
    .replace(ESCAPED_IN_PATHS, encodeURIComponent)
    .slice(0, 256);
}

/** A page path, or null when it does not start with "/". */
export function sanitizePath(val: unknown): string | null {
  if (typeof val !== 'string') {
    return null;
  }

  const path = cleanPath(val);
  return path.startsWith('/') ? path : null;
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

  const pasted = raw.trimStart();
  const trimmed = pasted.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith('slug:')) {
    const exact = trimmed.slice(5);
    return exact && exact === sanitizeSlug(exact) ? { slug: exact, path: null } : null;
  }

  let path = trimmed.startsWith('/') ? pasted : null;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      path = new URL(pasted).pathname;
    } catch {
      return null;
    }
  }

  if (path !== null) {
    const normalizedPath = `/${cleanPath(path).replace(/^\/+/, '')}`;
    const slug = slugFromPath(normalizedPath);
    return slug ? { slug, path: normalizedPath } : null;
  }

  const slug = sanitizeSlug(trimmed.split(/[?#]/)[0]).replace(/^\/+|\/+$/g, '');
  return slug ? { slug, path: null } : null;
}

/**
 * Parses a ?page= value of a report over all sites, with the site in front: a path or an address such as
 * `example.com/blog/hello/`, or `slug:example.com/<slug>` for exactly that page.
 */
export function parseSitePageParam(raw: string | null): PageParam | null {
  const value = raw?.trim();
  if (!value) {
    return null;
  }

  const exact = /^slug:([^/]+)\/(.+)$/.exec(value);
  if (exact) {
    return { slug: `${stripWww(exact[1])}/${sanitizeSlug(exact[2])}`, path: null };
  }

  const address = `https://${value.replace(/^https?:\/\//i, '')}`;
  const page = parsePageParam(address);
  if (!page) {
    // No page has this name, so the report is empty, and not one of all pages.
    return { slug: sanitizeSlug(value), path: null };
  }

  const domain = stripWww(new URL(address).hostname);
  return { slug: `${domain}/${page.slug}`, path: domain + page.path };
}

/** A cleaned tag stays the same when it is cleaned again: the report filters by the stored value. */
export function sanitizeUtm(val: unknown): string | null {
  if (typeof val !== 'string') {
    return null;
  }

  const text = val.toLowerCase().replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');
  return sanitizeString(text, 64).toWellFormed() || null;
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

const PERIODS: readonly Period[] = ['24h', '7d', '30d', '90d', '12mo', 'all', 'custom'];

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

export function nextSecond(date: Date) {
  return new Date((Math.floor(date.getTime() / 1000) + 1) * 1000);
}

export interface PeriodWindow {
  granularity: Granularity;
  from: Date;
  end: Date;
  previousFrom: Date;
  previousEnd: Date;
  currentLimit: Date;
  previousLimit: Date;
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
export function periodWindow(period: Period, now: Date, tzOffsetMinutes: number = 0, dates?: ReportDates, back = 0): PeriodWindow {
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

  if (period === 'custom') {
    if (!dates) {
      throw new Error('Custom reports require dates');
    }

    const singleDay = dates.from === dates.to;
    granularity = singleDay ? 'hour' : 'day';
    from = new Date(dates.from);
    end = new Date(Date.parse(dates.to) + DAY_MS);
    previousFrom = new Date(from.getTime() - (end.getTime() - from.getTime()));
    if (singleDay && end > local) {
      end = new Date(Date.UTC(y, m, d, local.getUTCHours() + 1));
    }

    next = (date) => new Date(date.getTime() + (singleDay ? HOUR_MS : DAY_MS));
  } else if (period === 'all') {
    granularity = 'month';
    from = new Date(offsetMs);
    end = local;
    previousFrom = from;
    next = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
  } else if (period === '24h') {
    granularity = 'hour';
    end = new Date(Date.UTC(y, m, d - back, local.getUTCHours() + 1));
    from = new Date(end.getTime() - 24 * HOUR_MS);
    previousFrom = new Date(from.getTime() - 24 * HOUR_MS);
    next = (date) => new Date(date.getTime() + HOUR_MS);
  } else if (period === '12mo') {
    granularity = 'month';
    end = new Date(Date.UTC(y - back, m + 1, 1));
    from = new Date(Date.UTC(y - back, m - 11, 1));
    previousFrom = new Date(Date.UTC(y - back, m - 23, 1));
    next = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
  } else {
    const days = Number.parseInt(period, 10);
    granularity = 'day';
    end = new Date(Date.UTC(y, m, d + 1 - back * days));
    from = new Date(end.getTime() - days * DAY_MS);
    previousFrom = new Date(from.getTime() - days * DAY_MS);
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
  const buckets = labels(from, end);
  if (period === 'all') {
    const currentMonth = bucketLabel(local, 'month');
    if (buckets[buckets.length - 1] !== currentMonth) {
      buckets.push(currentMonth);
    }
  }

  let previousEnd = from;
  if (local < end) {
    if (period === '12mo') {
      // Match the calendar day and clock, clamping leap day to March 1.
      const sameDay = Date.UTC(y - 1, m, d) + local.getTime() - Date.UTC(y, m, d);
      previousEnd = new Date(Math.min(sameDay, from.getTime()));
    } else {
      previousEnd = new Date(previousFrom.getTime() + local.getTime() - from.getTime());
    }
  }

  // Half-open SQL bounds include the observed second but never spill into
  // the next calendar period or create a comparison for all time.
  const currentLimit = period === 'all' || local < end ? nextSecond(now) : toUtc(end);
  const previousLimit = previousEnd < from ? nextSecond(toUtc(previousEnd)) : toUtc(from);
  return {
    granularity,
    currentLimit,
    previousLimit,
    previousEnd: toUtc(previousEnd),
    from: toUtc(from),
    end: toUtc(end),
    previousFrom: toUtc(previousFrom),
    buckets,
    previousBuckets: labels(previousFrom, from).slice(0, buckets.length),
  };
}

/** Only parse bucket labels produced by the reporting window, never arbitrary request input. */
export function bucketBounds(window: PeriodWindow, label: string, offset: number): { from: Date; end: Date } | null {
  const index = window.buckets.indexOf(label);
  if (index < 0) {
    return null;
  }

  function start(bucket: string): number {
    const local = bucket.length === 7 ? bucket + '-01' : bucket;
    const iso = local.length === 10 ? local + 'T00:00:00Z' : local.replace(' ', 'T') + ':00Z';
    return Date.parse(iso) - offset * MINUTE_MS;
  }

  const next = window.buckets[index + 1];
  return {
    from: new Date(Math.max(window.from.getTime(), start(label))),
    end: next ? new Date(Math.min(start(next), window.currentLimit.getTime())) : window.currentLimit,
  };
}

/**
 * The format SQLite's datetime('now') writes, so stored rows compare as strings.
 */
export function sqlDateTime(date: Date): string {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}
