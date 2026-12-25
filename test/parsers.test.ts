import { describe, expect, it } from 'vitest';
import {
  classifyReferrer,
  taggedSourceGroup,
  knownReferrerGroupMatchers,
  parseChannelFilter,
  parsePageParam,
  parseSitePageParam,
  parseReferrerFilter,
  parseUserAgent,
  sanitizeUtm,
  sanitizePath,
  sanitizeSlug,
  slugFromPath,
  referrerHostMatcher,
  referrerName,
} from '../src/utils';

const UA = {
  iphoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  androidTablet:
    'Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  fxios:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15',
  edgios:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 EdgiOS/126.0.2592.56 Mobile/15E148 Safari/605.1.15',
  edga: 'Mozilla/5.0 (Linux; Android 10; HD1913) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 EdgA/126.0.2592.56',
  edgWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.2592.56',
  samsung:
    'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36',
  opera:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 OPR/112.0.0.0',
  windowsChrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  chromeos:
    'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  macSafari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  linuxFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0',
};

describe('parseUserAgent', () => {
  it('reads iPhone Safari as iOS, mobile, Safari', () => {
    expect(parseUserAgent(UA.iphoneSafari)).toEqual({ os: 'iOS', device: 'mobile', browser: 'Safari' });
  });

  it('reads iPad as iOS tablet', () => {
    expect(parseUserAgent(UA.ipad)).toMatchObject({ os: 'iOS', device: 'tablet' });
  });

  it('reads an Android phone as Android, mobile, Chrome', () => {
    expect(parseUserAgent(UA.androidChrome)).toEqual({ os: 'Android', device: 'mobile', browser: 'Chrome' });
  });

  it('reads an Android device without "Mobile" as a tablet', () => {
    expect(parseUserAgent(UA.androidTablet)).toMatchObject({ os: 'Android', device: 'tablet' });
  });

  it('reads FxiOS as Firefox', () => {
    expect(parseUserAgent(UA.fxios)).toMatchObject({ os: 'iOS', browser: 'Firefox' });
  });

  it('reads EdgiOS, EdgA and Edg as Edge', () => {
    expect(parseUserAgent(UA.edgios).browser).toBe('Edge');
    expect(parseUserAgent(UA.edga).browser).toBe('Edge');
    expect(parseUserAgent(UA.edgWindows).browser).toBe('Edge');
  });

  it('reads SamsungBrowser as Samsung Internet', () => {
    expect(parseUserAgent(UA.samsung)).toMatchObject({ os: 'Android', device: 'mobile', browser: 'Samsung Internet' });
  });

  it('reads OPR as Opera', () => {
    expect(parseUserAgent(UA.opera).browser).toBe('Opera');
  });

  it('reads Windows Chrome as Windows desktop Chrome', () => {
    expect(parseUserAgent(UA.windowsChrome)).toEqual({ os: 'Windows', device: 'desktop', browser: 'Chrome' });
  });

  it('reads CrOS as ChromeOS', () => {
    expect(parseUserAgent(UA.chromeos)).toMatchObject({ os: 'ChromeOS', device: 'desktop', browser: 'Chrome' });
  });

  it('does not read a Microsoft app on a Mac as ChromeOS', () => {
    const teams = UA.macSafari + ' Microsoft Teams/24.1';
    expect(parseUserAgent(teams)).toMatchObject({ os: 'macOS', device: 'desktop' });
  });

  it('reads desktop Safari and Linux Firefox', () => {
    expect(parseUserAgent(UA.macSafari)).toEqual({ os: 'macOS', device: 'desktop', browser: 'Safari' });
    expect(parseUserAgent(UA.linuxFirefox)).toEqual({ os: 'Linux', device: 'desktop', browser: 'Firefox' });
  });

  it('handles a missing user agent', () => {
    expect(parseUserAgent(null)).toEqual({ os: 'Other', device: 'desktop', browser: 'Other' });
  });
});

describe('classifyReferrer', () => {
  const site = 'risanb.com';

  it('does not match substrings of other hosts', () => {
    expect(classifyReferrer('https://about.com/x', site)).toEqual({ host: 'about.com', group: 'other' });
    expect(classifyReferrer('https://dropbox.com', site)).toEqual({ host: 'dropbox.com', group: 'other' });
    expect(referrerName('about.com')).toBe('about.com');
  });

  it('reads t.co as X', () => {
    const result = classifyReferrer('https://t.co/abc', site);
    expect(result.group).toBe('social');
    expect(referrerName(result.host)).toBe('X');
  });

  it('reads Google country domains as Google search', () => {
    const result = classifyReferrer('https://www.google.co.id/', site);
    expect(result).toEqual({ host: 'google.co.id', group: 'search' });
    expect(referrerName(result.host)).toBe('Google');
  });

  it('reads AI assistants as ai', () => {
    const gemini = classifyReferrer('https://gemini.google.com/', site);
    expect(gemini.group).toBe('ai');
    expect(referrerName(gemini.host)).toBe('Gemini');

    const chatgpt = classifyReferrer('https://chatgpt.com/', site);
    expect(chatgpt.group).toBe('ai');
    expect(referrerName(chatgpt.host)).toBe('ChatGPT');
  });

  it('recognizes Android apps, Threads and newer assistants', () => {
    for (const [referrer, name, group] of [
      ['android-app://com.google.android.googlequicksearchbox/', 'Google', 'search'],
      ['android-app://com.google.android.gm/', 'Gmail', 'other'],
      ['android-app://com.linkedin.android/', 'LinkedIn', 'social'],
      ['android-app://com.reddit.frontpage/', 'Reddit', 'social'],
      ['android-app://com.twitter.android/', 'X', 'social'],
      ['android-app://com.facebook.katana/', 'Facebook', 'social'],
      ['android-app://com.instagram.android/', 'Instagram', 'social'],
      ['android-app://com.google.android.youtube/', 'YouTube', 'social'],
      ['android-app://com.openai.chatgpt/', 'ChatGPT', 'ai'],
      ['https://www.threads.com/@someone', 'Threads', 'social'],
      ['https://l.threads.com/', 'Threads', 'social'],
      ['https://chat.mistral.ai/', 'Mistral', 'ai'],
      ['https://www.meta.ai/', 'Meta AI', 'ai'],
      ['https://copilot.com/', 'Copilot', 'ai'],
      ['https://notebooklm.google.com/', 'NotebookLM', 'ai'],
    ]) {
      const result = classifyReferrer(referrer, site);

      expect(result.group, referrer).toBe(group);
      expect(referrerName(result.host), referrer).toBe(name);
    }
  });

  it('counts only assistant hosts in utm_source as AI assistants', () => {
    expect(taggedSourceGroup('chatgpt.com')).toBe('ai');
    expect(taggedSourceGroup('www.perplexity.ai')).toBe('ai');
    for (const source of [
      'chatgpt',
      'newsletter',
      'reddit.com',
      'notchatgpt.com',
      'newsletter/chat.chatgpt.com',
      'promo@news.claude.ai',
      'my chatgpt.com',
      '.chatgpt.com',
      'promo..chatgpt.com',
      'email-.chatgpt.com',
    ]) {
      expect(taggedSourceGroup(source), source).toBe('campaign');
    }
  });

  it('groups Grok and DeepSeek as AI assistants', () => {
    for (const [host, name] of [['grok.com', 'Grok'], ['chat.deepseek.com', 'DeepSeek']]) {
      const result = classifyReferrer(`https://${host}/`, site);

      expect(result.group).toBe('ai');
      expect(referrerName(result.host)).toBe(name);
    }
  });

  it('reads Gmail as other, not search', () => {
    const result = classifyReferrer('https://mail.google.com/', site);
    expect(result.group).toBe('other');
    expect(referrerName(result.host)).toBe('Gmail');
  });

  it('reads the same host as internal, with or without www', () => {
    expect(classifyReferrer('https://risanb.com/blog', site).group).toBe('internal');
    expect(classifyReferrer('https://www.risanb.com/blog', site).group).toBe('internal');
    expect(classifyReferrer('https://risanb.com/', 'www.risanb.com').group).toBe('internal');
  });

  it('reads a subdomain of the site as another site', () => {
    expect(classifyReferrer('https://blog.risanb.com', site)).toEqual({ host: 'blog.risanb.com', group: 'other' });
  });

  it('reads empty as direct and garbage as other', () => {
    expect(classifyReferrer('', site)).toEqual({ host: 'direct', group: 'direct' });
    expect(classifyReferrer(undefined, site)).toEqual({ host: 'direct', group: 'direct' });
    expect(classifyReferrer('not a url', site)).toEqual({ host: 'other', group: 'other' });
  });

  it('counts only google.<tld> as Google search, not other Google products', () => {
    for (const host of ['docs.google.com', 'drive.google.com', 'calendar.google.com', 'meet.google.com', 'groups.google.com']) {
      expect(classifyReferrer(`https://${host}/x`, site), host).toEqual({ host, group: 'other' });
    }

    const news = classifyReferrer('https://news.google.com/', site);
    expect(news.group).toBe('other');
    expect(referrerName(news.host)).toBe('Google News');

    expect(classifyReferrer('https://google.de/', site)).toEqual({ host: 'google.de', group: 'search' });
    expect(classifyReferrer('https://www.google.com.au/', site)).toEqual({ host: 'google.com.au', group: 'search' });
  });

  it('keeps Yahoo Mail out of search', () => {
    expect(classifyReferrer('https://mail.yahoo.com/', site).group).toBe('other');
    expect(classifyReferrer('https://search.yahoo.com/', site).group).toBe('search');
    expect(classifyReferrer('https://uk.search.yahoo.com/', site).group).toBe('search');
    expect(classifyReferrer('https://yahoo.com/', site).group).toBe('search');
  });

  it('matches Mastodon by known instances or a first label of "mastodon" only', () => {
    for (const host of ['mastodon.social', 'mastodon.online', 'mstdn.social', 'mastodon.example.org']) {
      expect(classifyReferrer(`https://${host}/@a`, site).group, host).toBe('social');
      expect(referrerName(host)).toBe('Mastodon');
    }

    expect(classifyReferrer('https://notmastodon.example.org/', site).group).toBe('other');
    expect(classifyReferrer('https://blog.mastodon.example.org/', site).group).toBe('other');
  });

  it('groups ya.ru as Yandex and developer publications as social', () => {
    expect(classifyReferrer('https://ya.ru/', site)).toEqual({ host: 'ya.ru', group: 'search' });
    expect(referrerName('ya.ru')).toBe('Yandex');

    for (const [host, name] of [
      ['daily.dev', 'daily.dev'],
      ['substack.com', 'Substack'],
      ['hashnode.dev', 'Hashnode'],
    ]) {
      const result = classifyReferrer(`https://${host}/`, site);

      expect(result.group).toBe('social');
      expect(referrerName(result.host)).toBe(name);
    }
  });

  it('knows subdomains of listed hosts and Mastodon instances', () => {
    expect(classifyReferrer('https://old.reddit.com/r/x', site).group).toBe('social');
    expect(referrerName('old.reddit.com')).toBe('Reddit');
    expect(classifyReferrer('https://mastodon.online/@a', site).group).toBe('social');
    expect(referrerName('mastodon.online')).toBe('Mastodon');
    expect(classifyReferrer('https://duckduckgo.com/', site).group).toBe('search');
    expect(classifyReferrer('https://yandex.ru/', site).group).toBe('search');
  });
});

describe('dashboard breakdown filters', () => {
  it('accepts only known source groups and treats an empty filter as absent', () => {
    expect(parseChannelFilter(null)).toEqual({ value: null, valid: true });
    expect(parseChannelFilter('')).toEqual({ value: null, valid: true });
    expect(parseChannelFilter('social')).toEqual({ value: 'social', valid: true });
    expect(parseChannelFilter('Social')).toEqual({ value: null, valid: false });
    expect(parseChannelFilter("social' OR 1=1 --")).toEqual({ value: null, valid: false });
  });

  it('accepts grouped referrer names, normalized hosts, and bounded campaign labels', () => {
    expect(parseReferrerFilter(null)).toEqual({ value: null, valid: true });
    expect(parseReferrerFilter('')).toEqual({ value: null, valid: true });
    expect(parseReferrerFilter('Hacker News')).toEqual({ value: 'Hacker News', valid: true });
    expect(parseReferrerFilter('unknown.example')).toEqual({ value: 'unknown.example', valid: true });
    expect(parseReferrerFilter('Weekly Digest')).toEqual({ value: 'weekly digest', valid: true });
    expect(parseReferrerFilter('weekly/digest')).toEqual({ value: 'weekly/digest', valid: true });
    expect(parseReferrerFilter('Müsli Digest')).toEqual({ value: 'müsli digest', valid: true });
    expect(parseReferrerFilter('https://unknown.example/path')).toEqual({ value: null, valid: false });
    expect(parseReferrerFilter('unknown.example/path')).toEqual({ value: null, valid: false });
    expect(parseReferrerFilter('news.ycombinator.com')).toEqual({ value: null, valid: false });
    expect(parseReferrerFilter('Direct')).toEqual({ value: null, valid: false });
    expect(parseReferrerFilter('campaign\nsource')).toEqual({ value: null, valid: false });
    expect(parseReferrerFilter('a'.repeat(254))).toEqual({ value: null, valid: false });
  });

  it('accepts any bounded stored UTM label in the campaign channel', () => {
    expect(parseReferrerFilter('https://newsletter.example/weekly', 'campaign')).toEqual({
      value: 'https://newsletter.example/weekly',
      valid: true,
    });
    expect(parseReferrerFilter('news.ycombinator.com', 'campaign')).toEqual({
      value: 'news.ycombinator.com',
      valid: true,
    });
    expect(parseReferrerFilter('Weekly/Digest', 'campaign')).toEqual({ value: 'weekly/digest', valid: true });
    expect(parseReferrerFilter('Müsli Digest', 'campaign')).toEqual({ value: 'müsli digest', valid: true });
    expect(parseReferrerFilter('Google', 'campaign')).toEqual({ value: 'Google', valid: true });
    expect(parseReferrerFilter('a'.repeat(65), 'campaign')).toEqual({ value: null, valid: false });
    expect(parseReferrerFilter('campaign\nsource', 'campaign')).toEqual({ value: null, valid: false });
  });

  it('returns bounded host aliases for grouped referrer names', () => {
    expect(referrerHostMatcher('X')).toEqual({
      exact: ['com.twitter.android'],
      domains: ['t.co', 'twitter.com', 'x.com'],
      prefixes: [],
      countryRoots: [],
    });
    expect(referrerHostMatcher('Google')).toEqual({
      exact: ['com.google.android.googlequicksearchbox'],
      domains: [],
      prefixes: [],
      countryRoots: ['google'],
    });
    expect(referrerHostMatcher('Yandex')).toEqual({
      exact: ['ya.ru'],
      domains: [],
      prefixes: [],
      countryRoots: ['yandex'],
    });
    expect(referrerHostMatcher('unknown.example')).toEqual({
      exact: ['unknown.example'],
      domains: [],
      prefixes: [],
      countryRoots: [],
    });
    expect(referrerHostMatcher('constructor')).toEqual({
      exact: ['constructor'],
      domains: [],
      prefixes: [],
      countryRoots: [],
    });
    expect(referrerHostMatcher('__proto__')).toBeNull();
    expect(referrerHostMatcher('toString')).toBeNull();
  });

  it('exposes the new known hosts and groups for historical rows', () => {
    const added = knownReferrerGroupMatchers(['Yandex', 'Grok', 'DeepSeek', 'daily.dev', 'Substack', 'Hashnode']);

    expect(added.map(({ name, group }) => [name, group])).toEqual([
      ['Grok', 'ai'],
      ['DeepSeek', 'ai'],
      ['Yandex', 'search'],
      ['daily.dev', 'social'],
      ['Substack', 'social'],
      ['Hashnode', 'social'],
    ]);
  });
});

describe('sanitizeUtm', () => {
  it.each([
    ['a space at the cut', 'x'.repeat(63) + ' sale', 'x'.repeat(63)],
    ['a control character', 'spring\tsale', 'spring sale'],
    ['a letter that gets longer in lowercase', 'İ'.repeat(64), 'i̇'.repeat(32)],
    ['half an emoji at the cut', 'x'.repeat(63) + '🎉', 'x'.repeat(63) + '\ufffd'],
  ])('stores %s in a form that a report can filter by', (_, raw, stored) => {
    expect(sanitizeUtm(raw)).toBe(stored);
    expect(sanitizeUtm(stored)).toBe(stored);
  });

  it('reads anything empty as no tag', () => {
    expect([' ', '\n', '', null, 5].map(sanitizeUtm)).toEqual([null, null, null, null, null]);
  });
});

describe('page IDs', () => {
  it('keeps the ID of every address made of letters, digits, _, -, / and escapes', () => {
    const before = (path: string) => {
      const trimmed = path.replace(/^\/+|\/+$/g, '');
      return (trimmed === '' ? 'index' : trimmed).trim().slice(0, 128).replace(/[^a-zA-Z0-9_\-\/]/g, '').toLowerCase();
    };

    for (const path of [
      '/',
      '/Blog/My-First_Post/',
      '/2024/05/21/hello',
      '/a%20b/',
      '/%E6%97%A5%E6%9C%AC%E8%AA%9E/',
      '/' + '%E6%97%A5'.repeat(28) + '/',
      '/' + 'long-'.repeat(50),
    ]) {
      expect(slugFromPath(path), path).toBe(before(path));
    }
  });

  it.each([
    ['/v1.2/', 'v1.2'],
    ['/v12/', 'v12'],
    ['/@risan/c++/', '@risan/c++'],
    ["/a~b!$&'()*;=/", "a~b!$&'()*;="],
    ['/a,b:c/', 'abc'],
  ])('gives %s the ID %s', (path, slug) => {
    expect(slugFromPath(path)).toBe(slug);
    expect(sanitizeSlug(slug)).toBe(slug);
  });

  it('gives a raw path the ID of the form that browsers send', () => {
    for (const path of [
      '/日本語/',
      '/東京 駅/',
      '/Привет/',
      '/naïve{x}^/',
      '/日\u3000',
      '/👋🏽/',
      '/' + '日'.repeat(300) + '/',
      '/' + '日'.repeat(14) + '/'.repeat(129) + 'x',
    ]) {
      const sent = new URL(path, 'https://example.com').pathname;
      expect(sanitizePath(path), path).toBe(sanitizePath(sent));
      expect(slugFromPath(sanitizePath(path)!), path).toBe(slugFromPath(sanitizePath(sent)!));
      expect(parsePageParam(`\u00a0${path}`), path).toEqual(parsePageParam(sent));
      expect(parsePageParam(`\u00a0https://example.com${path}`), path).toEqual(parsePageParam(sent));
    }
  });

  it('accepts half an emoji, which a cut can leave behind', () => {
    expect(slugFromPath(sanitizePath('/post-\ud83d')!)).toBe('post-efbfbd');
    expect(sanitizeSlug('post-\ud83d')).toBe('post-efbfbd');
  });

  it('ignores case and spaces in a slug the page sets itself', () => {
    expect(sanitizeSlug(' My Post ')).toBe('mypost');
    expect(sanitizeSlug('Жук')).toBe(sanitizeSlug('жук'));
  });
});

describe('parseSitePageParam', () => {
  it('splits the site from the page, and never turns a wrong name into no filter', () => {
    expect(parseSitePageParam(null)).toBeNull();
    expect(parseSitePageParam(' ')).toBeNull();
    expect(parseSitePageParam('a.com/blog/Hello')).toEqual({ slug: 'a.com/blog/hello', path: 'a.com/blog/Hello' });
    expect(parseSitePageParam('a.com/')).toEqual({ slug: 'a.com/index', path: 'a.com/' });
    expect(parseSitePageParam('slug:www.A.com/index')).toEqual({ slug: 'a.com/index', path: null });
    expect(parseSitePageParam('slug:a.com//x/')).toEqual({ slug: 'a.com//x/', path: null });
    expect(parseSitePageParam('https://www.a.com/x/?q=1')).toEqual({ slug: 'a.com/x', path: 'a.com/x/' });
    expect(parseSitePageParam('hello')).toEqual({ slug: 'hello/index', path: 'hello/' });
    for (const wrong of ['slug:hello', 'http://[invalid', '???']) {
      expect(parseSitePageParam(wrong), wrong).not.toBeNull();
    }
  });
});

describe('parsePageParam', () => {
  it('returns null for empty input', () => {
    expect(parsePageParam(null)).toBeNull();
    expect(parsePageParam('')).toBeNull();
    expect(parsePageParam('   ')).toBeNull();
    expect(parsePageParam('???')).toBeNull();
    expect(parsePageParam('https://')).toBeNull();
    expect(parsePageParam('http://[invalid')).toBeNull();
  });

  it('keeps plain slugs without a path lookup', () => {
    expect(parsePageParam('sqlite-is-enough')).toEqual({ slug: 'sqlite-is-enough', path: null });
    expect(parsePageParam('Blog/Post')).toEqual({ slug: 'blog/post', path: null });
    expect(parsePageParam('my-post/')).toEqual({ slug: 'my-post', path: null });
  });

  it('normalizes pasted paths and URLs', () => {
    expect(parsePageParam('/posts/sqlite-is-enough/')).toEqual({
      slug: 'posts/sqlite-is-enough',
      path: '/posts/sqlite-is-enough/',
    });
    expect(parsePageParam('//posts/x/?a=1#b')).toEqual({ slug: 'posts/x', path: '/posts/x/' });
    expect(parsePageParam('https://example.com/posts/sqlite-is-enough/?utm=1#top')).toEqual({
      slug: 'posts/sqlite-is-enough',
      path: '/posts/sqlite-is-enough/',
    });
    expect(parsePageParam('/')).toEqual({ slug: 'index', path: '/' });
    expect(parsePageParam('https://example.com/')).toEqual({ slug: 'index', path: '/' });
  });
});
