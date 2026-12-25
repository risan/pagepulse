import { ERROR_ORIGIN, dashboardAssets } from '../generated/dashboard-assets.generated';

const DASHBOARD_PREFIX = '/dashboard';

/** For every answer behind Cloudflare Access. */
export const ADMIN_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "frame-ancestors 'none'",
};

/** `errorOrigin` is only for the dashboard itself: a visitor without access must not see it. */
export function htmlCsp(errorOrigin = ''): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    `connect-src 'self' ${errorOrigin}`.trim(),
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ].join('; ');
}

function assetPath(pathname: string): string {
  const path = pathname.slice(DASHBOARD_PREFIX.length);
  return path.startsWith('/assets/') ? path : '/index.html';
}

function decodeAsset(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

export function serveDashboardAsset(request: Request): Response {
  const path = assetPath(new URL(request.url).pathname);
  const asset = dashboardAssets.get(path);
  if (!asset) {
    return new Response(null, { status: 404, headers: ADMIN_HEADERS });
  }

  const headers = new Headers(ADMIN_HEADERS);
  headers.set('Content-Type', asset.contentType);

  if (path === '/index.html') {
    headers.set('Content-Security-Policy', htmlCsp(ERROR_ORIGIN));
  } else {
    // The name of a built asset changes with its content, so a browser can keep it. The icons and the
    // city lookup keep their name, so a new version of them can take a day to arrive.
    headers.set('Cache-Control', asset.immutable ? 'private, max-age=31536000, immutable' : 'private, max-age=86400');
  }

  return new Response(decodeAsset(asset.base64), { headers });
}
