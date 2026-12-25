import { describe, expect, it } from 'vitest';
import { call, devAccess } from './helpers';

const BASE = 'https://stats.example.com';

async function dashboard(path: string = '/dashboard', access = true): Promise<Response> {
  return call(new Request(`${BASE}${path}`), access ? devAccess() : undefined);
}

function bundledAssetPaths(html: string): string[] {
  return [...html.matchAll(/(?:src|href)="(\/dashboard\/assets\/[^\"]+)"/g)].map((match) => match[1]);
}

describe('dashboard shell and assets', () => {
  it('serves the built Vue shell for the dashboard and nested routes without reflecting the query', async () => {
    const response = await dashboard('/dashboard?site=<script>alert(1)</script>');
    const html = await response.text();
    const nestedResponse = await dashboard('/dashboard/sites');

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(html).toContain('<div id="app"></div>');
    expect(html).toContain('<title>Pagepulse</title>');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toMatch(/(?:src|href)="https?:\/\//);
    expect(nestedResponse.status).toBe(200);
    expect(await nestedResponse.text()).toBe(html);
  });

  it('serves local JavaScript and CSS assets only after Access with dashboard security headers', async () => {
    const shellResponse = await dashboard();
    const paths = bundledAssetPaths(await shellResponse.text());
    const javascriptPath = paths.find((path) => path.endsWith('.js'));
    const stylesheetPath = paths.find((path) => path.endsWith('.css'));

    expect(javascriptPath).toBeDefined();
    expect(stylesheetPath).toBeDefined();

    for (const [path, contentType] of [
      [javascriptPath, 'javascript'],
      [stylesheetPath, 'text/css'],
    ] as const) {
      const denied = await dashboard(path!, false);
      const response = await dashboard(path!);

      expect(denied.status).toBe(403);
      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toContain(contentType);
      expect(denied.headers.get('Cache-Control')).toBe('no-store');
      expect(response.headers.get('Cache-Control')).toBe('private, max-age=31536000, immutable');
      expect(response.headers.get('X-Frame-Options')).toBe('DENY');
      expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(response.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
    }
  });

  it('bundles the logo, touch icons and city lookup for the dashboard', async () => {
    const html = await (await dashboard()).text();
    for (const file of ['pulse.svg', 'pulse-32.png', 'pulse-180.png']) {
      const path = '/dashboard/assets/' + file;
      expect(html).toContain(path);
      const image = await dashboard(path);
      expect(image.headers.get('Content-Type')).toMatch(/^image\//);
      expect(image.headers.get('Cache-Control')).toBe('private, max-age=86400');
    }

    const response = await dashboard('/dashboard/assets/city-centers.json');
    expect(response.headers.get('Cache-Control')).toBe('private, max-age=86400');
    const cities = await response.json<Record<string, [number, number]>>();
    expect(cities['ID:jakarta'][0]).toBeCloseTo(106.85, 0);
    expect(cities['ID:jakarta'][1]).toBeCloseTo(-6.21, 0);
  });

  it('keeps a restrictive CSP on the HTML shell and returns 404 for missing assets', async () => {
    const response = await dashboard();
    const policy = response.headers.get('Content-Security-Policy') ?? '';

    for (const directive of [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "font-src 'self'",
      "connect-src 'self'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "object-src 'none'",
    ]) {
      expect(policy).toContain(directive);
    }

    const missing = await dashboard('/dashboard/assets/missing.js');
    expect(missing.status).toBe(404);
    expect(missing.headers.get('X-Frame-Options')).toBe('DENY');
    expect(missing.headers.get('Cache-Control')).toBe('no-store');
  });

  it('returns 404 for unknown and prototype-named assets only after Access', async () => {
    for (const path of [
      '/dashboard/assets/missing.js',
      '/dashboard/assets/__proto__',
      '/dashboard/assets/constructor',
      '/dashboard/assets/toString',
    ]) {
      const denied = await dashboard(path, false);
      const response = await dashboard(path);

      expect(denied.status).toBe(403);
      expect(response.status).toBe(404);
      expect(response.headers.get('X-Frame-Options')).toBe('DENY');
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    }
  });
});
