// 执行 wrangler 的共用小工具
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
export const ROOT = path.join(import.meta.dirname, '..');
export function wrangler(args: string[], opt?: { input?: string; ok?: false }): string;
export function wrangler(args: string[], opt: { ok: true }): { ok: boolean; out: string }; // 失败也不报错，自己看结果
export function wrangler(args: string[], { input, ok = false }: { input?: string; ok?: boolean } = {}) {
  const r = spawnSync(process.execPath, [process.env.WRANGLER_JS || path.join(ROOT, 'node_modules/wrangler/bin/wrangler.js'), ...args], { cwd: ROOT, input, encoding: 'utf8', maxBuffer: 1e9, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' } });
  if (r.status !== 0 && !ok) throw new Error(`wrangler ${args.slice(0, 3).join(' ')} 失败：\n${r.stdout}\n${r.stderr}`);
  return ok ? { ok: r.status === 0, out: r.stdout + r.stderr } : r.stdout;
}
// 正式版的资料库编号由部署程序写在 wrangler.deploy.jsonc
const DEPLOYED = path.join(ROOT, 'wrangler.deploy.jsonc');
export function d1<T = unknown>(where: string, sql: string): T[] {
  if (where === '--remote' && !fs.existsSync(DEPLOYED)) throw new Error('这台机器还没部署过，请先执行 npm run deploy:local');
  return JSON.parse(wrangler(['d1', 'execute', 'DB', where, '--json', '--yes', ...(where === '--remote' ? ['--config', DEPLOYED] : []), '--command', sql])).at(-1).results;
}
