import { describe, expect, it } from 'vitest';
import { call, devAccess } from './helpers';

const BASE = 'https://stats.example.com';

async function dashboard(query: string = ''): Promise<string> {
  const response = await call(new Request(`${BASE}/dashboard${query}`), devAccess());
  expect(response.status).toBe(200);
  expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
  return response.text();
}

function inlineScripts(html: string): string[] {
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]);
}

describe('dashboard HTML (AC2, R5)', () => {
  it('never reflects request input', async () => {
    const attack = '?site=<script>alert(1)</script>&period="><img src=x onerror=alert(2)>&page=<b>x</b>&view=sites';
    const html = await dashboard(attack);

    expect(html).not.toContain('<script>alert(1)');
    expect(html).not.toContain('onerror=alert');
    expect(html).not.toContain('<b>x</b>');
    expect(html).toBe(await dashboard());
  });

  it('builds the page with text nodes only, never HTML strings', async () => {
    const html = await dashboard();
    const scripts = inlineScripts(html);

    expect(scripts).toHaveLength(1);
    for (const sink of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function']) {
      expect(scripts[0]).not.toContain(sink);
    }

    expect(scripts[0]).toContain('textContent');
    expect(() => new Function(scripts[0])).not.toThrow();
  });

  it('loads no third-party resources', async () => {
    const html = await dashboard();

    expect(html).not.toContain('fonts.googleapis.com');
    expect(html).not.toMatch(/<(link|script)[^>]+(href|src)="https?:/);
  });

  it('talks only to the admin API and the Access logout', async () => {
    const [script] = inlineScripts(await dashboard());

    expect(script).toContain('/dashboard/api/breakdown');
    expect(script).toContain('/dashboard/api/sites');
    expect(script).toContain('/dashboard/api/me');
    expect(script).toContain('/cdn-cgi/access/logout');
    expect(script).not.toContain('/api/v1/analytics');
    expect(script).not.toContain('localStorage');
    expect(script).not.toContain('Authorization');
  });

  it('carries the plain-English labels and chart fallbacks', async () => {
    const html = await dashboard();

    for (const text of [
      'Different people, counted without cookies.',
      'Visitors who left after one page.',
      'How long a page stayed open and visible, on average.',
      'Show as table',
      ' online',
      'Worth knowing',
      'When readers arrive',
      'How long they stay',
      'How far they scroll',
      'Your Access session expired. Reload the page to sign in again.',
      'Add ?utm_source=newsletter to a link to see it as a campaign.',
      'partial before',
    ]) {
      expect(html).toContain(text);
    }
  });

  it('supports source filters, all-time reporting, and explicit refresh controls', async () => {
    const html = await dashboard();
    const [script] = inlineScripts(html);

    for (const text of [
      "params.get('channel')",
      "params.get('referrer')",
      "query.set('channel'",
      "query.set('referrer'",
      'chips.forEach(function (chip)',
      "'12mo', 'all'",
      "period === 'all' ? 'All' : period",
      'Refresh',
      'Updated ',
      'aria-pressed',
    ]) {
      expect(script).toContain(text);
    }

    expect(html).toContain('.source-channel-note');
  });

  it('explains partial coverage and uses external views for source shares', async () => {
    const [script] = inlineScripts(await dashboard());

    for (const text of [
      'of views have visitor IDs',
      'of views include time data',
      'data.summary.external_views',
      'previous period',
      'showPrevious',
      "state.period !== 'all'",
      "state.metric === 'likes' && !canShowLikes()",
    ]) {
      expect(script).toContain(text);
    }
  });

  it('filters optional header children and clears source filters from top navigation', async () => {
    const [script] = inlineScripts(await dashboard());

    expect(script).toContain('headerEl.replaceChildren(...headerChildren.filter(Boolean))');
    expect(script).toContain("navLink({ view: null, page: null, channel: null, referrer: null }, { class: 'brand' }");
    expect(script).toContain("navLink({ view: 'sites', page: null, channel: null, referrer: null }, null, 'Sites')");
  });

  it('is 403 without ctx.access', async () => {
    const response = await call(new Request(`${BASE}/dashboard`));
    expect(response.status).toBe(403);
  });
});

describe('dashboard fonts', () => {
  it('serves both self-hosted fonts the page links to, cacheable for a year', async () => {
    const html = await dashboard();
    const urls = [...html.matchAll(/url\('(\/dashboard\/fonts\/[a-z-]+-[0-9a-f]{10}\.woff2)'\)/g)].map((m) => m[1]);
    expect(new Set(urls).size).toBe(2);

    for (const url of new Set(urls)) {
      const response = await call(new Request(`${BASE}${url}`), devAccess());
      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toBe('font/woff2');
      expect(response.headers.get('Cache-Control')).toContain('immutable');
      const bytes = new Uint8Array(await response.arrayBuffer());
      // Every WOFF2 file starts with the signature "wOF2".
      expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('wOF2');
    }
  });

  it('answers 404 for an unknown font and 403 without Access', async () => {
    expect((await call(new Request(`${BASE}/dashboard/fonts/nope.woff2`), devAccess())).status).toBe(404);
    expect((await call(new Request(`${BASE}/dashboard/fonts/__proto__`), devAccess())).status).toBe(404);
    const html = await dashboard();
    const url = /url\('(\/dashboard\/fonts\/[^']+)'\)/.exec(html)?.[1];
    expect((await call(new Request(`${BASE}${url}`))).status).toBe(403);
  });
});
