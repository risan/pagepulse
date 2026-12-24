import { waitUntil } from 'cloudflare:workers';
import { ERROR_REPORTS } from '../generated/dashboard-assets.generated';
import { Client } from '../web/vendor/ooops/index.js';

/**
 * Sends an error to the tracker of the build, after the response. Does nothing when error reports are off (see
 * docs/setup.md). `part` says what failed; it is sent as it is, so it must never hold data.
 */
export function reportError(error: unknown, part: string): void {
  if (!ERROR_REPORTS) {
    return;
  }

  try {
    // One client for each error, because a Worker cannot share timers and requests between its events.
    const client = new Client({
      ...ERROR_REPORTS,
      environment: 'production',
      redact: true,
      captureUnhandled: false,
      breadcrumbs: false,
      captureDisplay: false,
    });
    client.captureException(error, { tags: { part } });
    waitUntil(client.flush().finally(() => client.close()));
  } catch {
    // The caller has logged the error, and a failed report must not change its answer.
  }
}
