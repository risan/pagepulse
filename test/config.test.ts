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
  it('keeps error logs but no invocation logs, which would store IP addresses and user agents', () => {
    const config = parseJsonc(wranglerConfig);

    expect(config.observability).toEqual({
      enabled: true,
      logs: { enabled: true, invocation_logs: false },
    });
  });

  it('builds local dashboard assets and sends requests through the Worker first', () => {
    const config = parseJsonc(wranglerConfig);

    expect(config.build).toMatchObject({
      command: 'npm run build',
      watch_dir: ['./src', './web'],
    });
    expect(config.assets).toMatchObject({
      directory: './dist',
      binding: 'ASSETS',
      html_handling: 'none',
      not_found_handling: 'none',
      run_worker_first: true,
    });
  });
});
