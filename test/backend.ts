// Starts a backend for testing: d1 = Cloudflare's local simulator, mysql = Node + MySQL as in dev
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFileSync, type ChildProcessByStdio } from 'node:child_process';
import type { Readable } from 'node:stream';
import { ROOT, WRANGLER } from '../scripts/root.ts';
import type { Env } from '../worker/types.ts';

export interface D1Env { DB: D1Database; FILES: R2Bucket }
export interface Backend {
  url: string; dir: string; db: Env['DB']; env?: D1Env; // Only d1 has env
  rows<T = unknown>(q: string): Promise<T[]>; log(): string; stop(): Promise<void>;
}
// Shared by the U (a signed-in person) of every test: the arguments of a request and the response
export type Call = [method: string, path: string, body?: object | null, headers?: Record<string, string>];
export interface Res { s: number; j: any }

const WR = WRANGLER();
const ENV = { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' };
export function vapidKeys() { const k = crypto.createECDH('prime256v1'); k.generateKeys(); return { publicKey: k.getPublicKey('base64url'), privateKey: Buffer.from(k.getPrivateKey('hex').padStart(64, '0'), 'hex').toString('base64url') }; }

process.once('SIGTERM', () => process.exit(143));
// WRANGLER_CONFIG is another file to use instead of wrangler.jsonc, for a project that also tests a different setup
export async function start(kind: string, port = kind === 'd1' ? 3999 : 3989, vars: Record<string, string> = {}): Promise<Backend> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'et-')), url = `http://127.0.0.1:${port}`;
  let p: ChildProcessByStdio<null, Readable, Readable>, rows!: Backend['rows'], raw!: Env['DB'], extra = async () => {};
  if (kind === 'd1') {
    const v = vapidKeys(), envFile = path.join(dir, 'vars');
    fs.writeFileSync(envFile, `VAPID_PUBLIC_KEY=${v.publicKey}\nVAPID_PRIVATE_KEY=${v.privateKey}\nGOOGLE_MAPS_KEY=test-key\n${Object.entries(vars).map(([k, x]) => `${k}=${x}\n`).join('')}`);
    execFileSync(process.execPath, [WR, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', dir], { cwd: ROOT, env: ENV, stdio: 'pipe' });
    p = spawn(process.execPath, [WR, 'dev', '--port', String(port), '--inspector-port', String(port + 1000), '--persist-to', dir, ...(process.env.WRANGLER_CONFIG ? ['--config', process.env.WRANGLER_CONFIG] : []), '--env-file', envFile, '--test-scheduled', '--show-interactive-dev-session=false'], { cwd: ROOT, env: ENV, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  } else {
    const { openDb } = await import('../server/mysql.ts'), { dbConfig } = await import('../server/config.ts');
    p = spawn(process.execPath, ['--import', 'tsx', 'server/main.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), DATA_DIR: dir, PUBLIC_URL: '', GOOGLE_MAPS_KEY: 'test-key', TRUST_PROXY: '1', BACKUP_DIR: '', ...vars }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    const db = await openDb(dbConfig(vars.DB_CONFIG), { schema: false }); rows = q => db.all(q); raw = db; extra = () => db.close();
  }
  process.on('exit', () => { try { process.kill(-p.pid!); } catch { /* already ended */ } }); // Stop the backend even if the test is interrupted or times out
  let log = ''; for (const s of [p.stdout, p.stderr]) s.on('data', d => { log += d; });
  for (let i = 0; ; i++) {
    try { if ((await fetch(url + '/api/me')).status === 401) break; } catch { /* not up yet */ }
    if (i > 120 || p.exitCode !== null) throw new Error('the backend did not start:\n' + log);
    await new Promise(r => setTimeout(r, 250));
  }
  if (kind === 'd1') { // Connect to the database only once the backend is up: two opening the same file at the same time lock each other out on a busy computer
    const { getPlatformProxy } = await import('wrangler');
    const px = await getPlatformProxy<D1Env>({ configPath: path.join(ROOT, 'wrangler.jsonc'), persist: { path: path.join(dir, 'v3') } });
    rows = async <T>(q: string) => (await px.env.DB.prepare(q).all<T>()).results; raw = px.env.DB; extra = () => px.dispose();
    Object.assign(start, { env: px.env });
  }
  return { url, rows, db: raw, dir, env: (start as { env?: D1Env }).env, log: () => log, async stop() { await extra(); try { process.kill(-p.pid!); } catch { /* already ended */ } await new Promise(r => setTimeout(r, 500)); fs.rmSync(dir, { recursive: true, force: true }); } };
}
