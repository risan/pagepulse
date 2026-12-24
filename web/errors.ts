import { captureException, init, type Client } from './vendor/ooops/index.js';

// Off unless the build has both variables, so a copy of Pagepulse reports to nobody (see docs/setup.md).
export function startErrorReports(
  endpoint: string | undefined = import.meta.env.VITE_OOOPS_ENDPOINT,
  key: string | undefined = import.meta.env.VITE_OOOPS_KEY,
  release?: string,
): Client | null {
  if (!endpoint || !key) {
    return null;
  }

  return init({ endpoint, key, release, environment: 'production' });
}

export function reportError(error: unknown): void {
  console.error(error);
  captureException(error);
}
