import { captureException, init, type Client } from './vendor/ooops/index.js';

// Off unless the build has both variables, so a copy of Pagepulse reports to nobody (see docs/setup.md). Only a build
// in Cloudflare has a release, so a build on somebody's own computer never reports.
export function startErrorReports(
  endpoint: string | undefined,
  key: string | undefined,
  release: string | undefined,
): Client | null {
  if (!endpoint || !key || !release) {
    return null;
  }

  return init({ endpoint, key, release, environment: 'production', redact: true });
}

export function reportError(error: unknown): void {
  console.error(error);
  captureException(error);
}
