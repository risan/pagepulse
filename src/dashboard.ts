import { ERROR_ORIGIN, dashboardAssets } from '../generated/dashboard-assets.generated';

const DASHBOARD_PREFIX = '/dashboard';

const HTML_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  `connect-src 'self' ${ERROR_ORIGIN}`.trim(),
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join('; ');

const ADMIN_ASSET_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "frame-ancestors 'none'",
};

function assetPath(pathname: string): string | null {
  const dashboardPath = pathname.slice(DASHBOARD_PREFIX.length);

  if (dashboardPath === '' || dashboardPath === '/') {
    return '/index.html';
  }

  if (dashboardPath.startsWith('/assets/')) {
    return dashboardPath;
  }

  return '/index.html';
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
  const requestedPath = assetPath(new URL(request.url).pathname);
  const asset = requestedPath === null ? undefined : dashboardAssets.get(requestedPath);
  if (!asset) {
    return new Response(null, {
      status: 404,
      headers: ADMIN_ASSET_HEADERS,
    });
  }

  const headers = new Headers(ADMIN_ASSET_HEADERS);
  headers.set('Content-Type', asset.contentType);

  // The name of a built asset changes with its content, so a browser can keep it.
  if (asset.immutable) {
    headers.set('Cache-Control', 'private, max-age=31536000, immutable');
  }

  if (requestedPath === '/index.html') {
    headers.set('Content-Security-Policy', HTML_CSP);
  }

  return new Response(decodeAsset(asset.base64), {
    headers,
  });
}
