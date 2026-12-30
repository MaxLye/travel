// Runs a wrangler command on the live site: npm run cf -- d1 time-travel info easy-travel
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from './cf.ts';
const r = spawnSync(process.execPath, [path.join(ROOT, 'node_modules/wrangler/bin/wrangler.js'), ...process.argv.slice(2), '--config', path.join(ROOT, 'wrangler.deploy.jsonc')], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' } });
process.exit(r.status ?? 1);
