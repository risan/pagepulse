import { describe, expect, it } from 'vitest';
import wranglerConfig from '../wrangler.jsonc?raw';

function parseJsonc(text: string): Record<string, unknown> {
  const withoutComments = text
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n');
  return JSON.parse(withoutComments);
}

describe('wrangler.jsonc', () => {
  it('uses the Pagepulse Worker name', () => {
    const config = parseJsonc(wranglerConfig);

    expect(config.name).toBe('pagepulse');
  });

  it('keeps error logs but no invocation logs, which would store IP addresses and user agents', () => {
    const config = parseJsonc(wranglerConfig);

    expect(config.observability).toEqual({
      enabled: true,
      logs: { enabled: true, invocation_logs: false },
    });
  });

  it('checks every hour whether an email is due', () => {
    expect(parseJsonc(wranglerConfig).triggers).toEqual({ crons: ['0 * * * *'] });
  });

  it('sends email only from production, and never from a local run or a test', () => {
    const config = parseJsonc(wranglerConfig) as {
      send_email: Record<string, unknown>[];
      vars: Record<string, string>;
      previews: Record<string, unknown>;
    };

    expect(config.send_email).toEqual([{ name: 'EMAIL' }]);
    expect(config.previews.send_email).toBeUndefined();
    expect(config.vars).not.toHaveProperty('REPORT_EMAIL');
  });

  it('does not route requests through the static asset handler before the Worker', () => {
    const config = parseJsonc(wranglerConfig);

    expect(config.build).toMatchObject({
      command: 'npm run build',
      watch_dir: ['./src', './web'],
    });
    expect(config.assets).toBeUndefined();
  });
});
