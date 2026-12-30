// Shared helper for running wrangler
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
export const ROOT = path.join(import.meta.dirname, '..');
export function wrangler(args: string[], opt?: { input?: string; ok?: false }): string;
export function wrangler(args: string[], opt: { ok: true }): { ok: boolean; out: string }; // Do not throw on failure; the caller checks the result
export function wrangler(args: string[], { input, ok = false }: { input?: string; ok?: boolean } = {}) {
  const r = spawnSync(process.execPath, [process.env.WRANGLER_JS || path.join(ROOT, 'node_modules/wrangler/bin/wrangler.js'), ...args], { cwd: ROOT, input, encoding: 'utf8', maxBuffer: 1e9, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' } });
  if (r.status !== 0 && !ok) throw new Error(`wrangler ${args.slice(0, 3).join(' ')} failed:\n${r.stdout}\n${r.stderr}`);
  return ok ? { ok: r.status === 0, out: r.stdout + r.stderr } : r.stdout;
}
// The live database id is written to wrangler.deploy.jsonc by the deploy script
const DEPLOYED = path.join(ROOT, 'wrangler.deploy.jsonc');
export function d1<T = unknown>(where: string, sql: string): T[] {
  if (where === '--remote' && !fs.existsSync(DEPLOYED)) throw new Error('Nothing has been deployed from this machine yet. Run npm run deploy:local first');
  return JSON.parse(wrangler(['d1', 'execute', 'DB', where, '--json', '--yes', ...(where === '--remote' ? ['--config', DEPLOYED] : []), '--command', sql])).at(-1).results;
}
