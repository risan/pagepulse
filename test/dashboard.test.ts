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
      'Different people. Counted once per day, without cookies.',
      'Visitors who left after one page.',
      'Time the page was open and visible.',
      'Times in UTC',
      'Show as table',
      'online now',
      'Your Access session expired. Reload the page to sign in again.',
      'Tag links with ?utm_source=newsletter to see them here.',
    ]) {
      expect(html).toContain(text);
    }
  });

  it('is 403 without ctx.access', async () => {
    const response = await call(new Request(`${BASE}/dashboard`));
    expect(response.status).toBe(403);
  });
});
