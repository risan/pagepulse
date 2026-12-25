import { bindings, defineConfig, triggers } from 'cf/config';

const rateLimit = (namespace: string, limit: number) => bindings.rateLimit({ namespace, simple: { limit, period: 60 } });

export default defineConfig(({ isPreview, mode }) => {
  const worker = {
    name: 'pagepulse',
    compatibilityDate: '2026-12-20',
    entrypoint: 'src/index.ts',
    // Only your own domain. A deploy without these lines would switch the public *.workers.dev address on.
    workersDev: false,
    previewUrls: false,
    // Invocation logs would store every request's headers (IP address, user agent); keep only
    // what the code logs, which is errors.
    observability: { enabled: true, logs: { enabled: true, invocationLogs: false } },
    // Local `cf dev` only: simulates Cloudflare Access so ctx.access is set. Production ignores it.
    access: { dev: { aud: 'local-dev', identity: { email: 'dev@localhost' } } },
  };

  // Builds of other branches run `cf previews deploy`. They cannot send email, and they use their own database
  // and rate-limit counters so test traffic never reaches production stats.
  if (isPreview) {
    return {
      worker: {
        ...worker,
        env: {
          DB: bindings.d1({ name: 'cf-analytics-preview', id: 'd0157938-5d46-4b00-8f4e-7befcfe747a1' }),
          EVENT_LIMITER: rateLimit('1101', 120),
          LIKE_LIMITER: rateLimit('1102', 30),
        },
      },
    };
  }

  // `npm run deploy:backups`. Off by default, because R2 asks for a payment method, and a deploy to an
  // account without R2 would fail.
  const backups = mode === 'backups';

  return {
    worker: {
      ...worker,
      triggers: [
        // Every hour: sends the weekly email and traffic spike emails when they are due (src/emails.ts).
        triggers.scheduled({ schedule: '0 * * * *' }),
        ...(backups ? [triggers.scheduled({ schedule: '*/5 * * * *' })] : []),
      ],
      env: {
        // Without an ID, the first deploy creates the database, and later deploys keep the one that is connected.
        // When Cloudflare cannot say which one that is, `cf` creates another one, so an install should set its ID
        // (docs/setup.md). The ID is not in this file, because the deploy button copies the file for other people.
        DB: bindings.d1({ id: process.env.DATABASE_ID }),
        // With a name, `cf` finds the bucket again after a time without backups.
        BACKUPS: backups && bindings.r2({ name: `${worker.name}-backups` }),
        // Never add `dev: { remote: true }` here: local runs and tests would then send real email.
        EMAIL: bindings.sendEmail({}),
        // Emails stay off until the secret REPORT_EMAIL holds the recipient (see docs/setup.md).
        REPORT_FROM: bindings.text('pagepulse@risanb.com'),
        REPORT_TIME_ZONE: bindings.text('Asia/Jakarta'),
        DASHBOARD_URL: bindings.text('https://stats.risanb.com'),
        // `npm run dev` only. Your own install sets it as a secret (docs/mcp.md).
        MCP_ACCESS_AUD: mode === 'development' && bindings.text(worker.access.dev.aud),
        EVENT_LIMITER: rateLimit('1001', 120),
        LIKE_LIMITER: rateLimit('1002', 30),
      },
    },
  };
});
