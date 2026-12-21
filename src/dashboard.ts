const DASHBOARD_PREFIX = '/dashboard';

const HTML_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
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

function assetPath(pathname: string): string {
  const dashboardPath = pathname.slice(DASHBOARD_PREFIX.length);

  if (dashboardPath === '' || dashboardPath === '/') {
    return '/index.html';
  }

  if (dashboardPath.startsWith('/assets/')) {
    return dashboardPath;
  }

  return '/index.html';
}

export async function serveDashboardAsset(request: Request, assets: Fetcher): Promise<Response> {
  const assetUrl = new URL(request.url);
  const requestedPath = assetPath(assetUrl.pathname);
  assetUrl.pathname = requestedPath;

  const assetResponse = await assets.fetch(new Request(assetUrl, request));
  const headers = new Headers(assetResponse.headers);

  for (const [name, value] of Object.entries(ADMIN_ASSET_HEADERS)) {
    headers.set(name, value);
  }

  if (requestedPath === '/index.html') {
    headers.set('Content-Type', 'text/html; charset=utf-8');
    headers.set('Content-Security-Policy', HTML_CSP);
  }

  return new Response(assetResponse.body, {
    status: assetResponse.status,
    statusText: assetResponse.statusText,
    headers,
  });
}
