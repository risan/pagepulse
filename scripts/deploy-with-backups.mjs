// Deploys wrangler.jsonc plus the daily backup. The backup is not in wrangler.jsonc itself, because R2 asks
// for a payment method, and a deploy to an account without R2 would fail.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { experimental_readRawConfig as readRawConfig } from 'wrangler';

const root = fileURLToPath(new URL('../', import.meta.url));
const { rawConfig: config } = readRawConfig({ config: `${root}wrangler.jsonc` });
const withBackups = {
  ...config,
  // A bucket name may not have underscores, and at most 63 characters.
  r2_buckets: [...(config.r2_buckets ?? []), { binding: 'BACKUPS', bucket_name: `${config.name.replaceAll('_', '-').slice(0, 55)}-backups` }],
  triggers: { ...config.triggers, crons: [...(config.triggers?.crons ?? []), '*/5 * * * *'] },
};
writeFileSync(`${root}wrangler.backups.json`, `${JSON.stringify(withBackups, null, 2)}\n`);

const { status } = spawnSync(
  'npx',
  ['wrangler', 'deploy', '--config', 'wrangler.backups.json', ...process.argv.slice(2)],
  { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' },
);
process.exit(status ?? 1);
