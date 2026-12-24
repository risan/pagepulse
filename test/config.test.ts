import { describe, expect, it } from 'vitest';
import config from '../cloudflare.config';
import { BACKUP_CRON } from '../src/backup';

/** The settings that a command gives to Cloudflare. */
function settings(mode = 'production', isPreview = false) {
  const { worker } = config({ mode, isPreview });

  return JSON.parse(JSON.stringify(worker)) as {
    name: string;
    observability: unknown;
    workersDev?: boolean;
    previewUrls?: boolean;
    assets?: unknown;
    triggers?: { type: string; schedule: string }[];
    env: Record<string, unknown>;
  };
}

const schedules = (mode?: string) => settings(mode).triggers?.map(({ schedule }) => schedule);

describe('cloudflare.config.ts', () => {
  it('uses the Pagepulse Worker name', () => {
    expect(settings().name).toBe('pagepulse');
  });

  it('keeps error logs but no invocation logs, which would store IP addresses and user agents', () => {
    for (const isPreview of [false, true]) {
      expect(settings('production', isPreview).observability).toEqual({
        enabled: true,
        logs: { enabled: true, invocationLogs: false },
      });
    }
  });

  it('has no public address besides the own domain', () => {
    expect(settings()).toMatchObject({ workersDev: false, previewUrls: false });
    expect(settings('backups')).toMatchObject({ workersDev: false, previewUrls: false });
  });

  it('checks every hour whether an email is due', () => {
    expect(schedules()).toEqual(['0 * * * *']);
  });

  it('adds the bucket and the timer of the backup only with `npm run deploy:backups`', () => {
    expect(settings().env.BACKUPS).toBe(false);
    expect(settings('backups').env.BACKUPS).toEqual({ type: 'r2' });
    expect(schedules('backups')).toEqual(['0 * * * *', BACKUP_CRON]);

    const { BACKUPS: _off, ...normal } = settings().env;
    const { BACKUPS: _on, ...withBackups } = settings('backups').env;
    expect(withBackups).toEqual(normal);
  });

  it('holds no database ID, so a deploy keeps the connected database and a new install creates its own', () => {
    expect(settings().env.DB).toEqual({ type: 'd1' });
    expect(settings('backups').env.DB).toEqual({ type: 'd1' });
  });

  it('gives previews their own database and counters, and neither emails nor timers', () => {
    const preview = settings('production', true);

    expect(preview.env.DB).toMatchObject({ type: 'd1', name: 'cf-analytics-preview', id: expect.any(String) });
    expect(Object.keys(preview.env).sort()).toEqual(['DB', 'EVENT_LIMITER', 'LIKE_LIMITER']);
    expect(preview.env.EVENT_LIMITER).not.toEqual(settings().env.EVENT_LIMITER);
    expect(preview.env.LIKE_LIMITER).not.toEqual(settings().env.LIKE_LIMITER);
    expect(preview.triggers).toBeUndefined();
  });

  it('never sends email from a local run or a test, and holds no recipient', () => {
    expect(settings().env.EMAIL).toEqual({ type: 'send-email' });
    expect(settings().env).not.toHaveProperty('REPORT_EMAIL');
  });

  it('does not route requests through the static asset handler before the Worker', () => {
    expect(settings().assets).toBeUndefined();
  });
});
