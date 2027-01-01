// Browser tests: node --import tsx test/e2e/run.ts <d1|mysql> <screenshot folder>. Every flow has its own backend. ONLY=main,lang runs just those, JOBS=2 changes how many run at once (depends on the number of cores at first; all at once is so slow that they time out)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { makeDb } from '../../worker/util.ts';
import { start } from '../backend.ts';
const [, , kind, out] = process.argv, confs = (process.env.DB_CONFIGS || '').split(' '), ALL = ['main', 'split-photo', 'theme', 'security', 'convert', 'dialog', 'lang', 'drop', 'offline', 'sync', 'alias', 'reply', 'pin', 'album', 'close', 'people', 'map', 'spots', 'using', 'avatar', 'dms', 'circles', 'admin', 'guide', 'touch', 'trip', 'lock', 'repay', 'photos', 'reset', 'push', 'sheet'], LIST = process.env.ONLY ? process.env.ONLY.split(',') : ALL, base = kind === 'd1' ? 3900 : 3920;
fs.mkdirSync(out, { recursive: true });
const jobs = Number(process.env.JOBS) || Math.max(2, os.availableParallelism() - 2), todo = [...LIST], bad: string[] = [], t0 = Date.now();
async function flow(n: string) {
  const i = ALL.indexOf(n), b = await start(kind, base + i, confs[i] ? { DB_CONFIG: confs[i] } : {});
  try {
    const code = await new Promise<number | null>(ok => {
      let log = ''; const p = spawn(process.execPath, ['--import', 'tsx', path.join(import.meta.dirname, n + '.ts'), String(base + i), out], { timeout: 90000, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], env: { ...process.env, LC_ALL: 'C.UTF-8' } }); // Without a UTF-8 locale Chrome cannot save file names in Chinese
      p.on('message', async login => { await makeDb(b.db).run('UPDATE users SET admin=1 WHERE login=?', String(login)); p.send('ok'); }); // Site admins can only be set on the server, so flows that need one ask us to do it
      for (const s of [p.stdout!, p.stderr!]) s.on('data', d => { log += d; });
      p.on('close', c => { console.log(`===== ${kind} ${n}: ${c === 0 ? 'passed' : 'failed'}\n${log}`); if (c) console.log(b.log().slice(-1500)); if (c !== 0 && process.env.GITHUB_ACTIONS) console.log(`::error title=${kind} ${n}::${(c === null ? 'Took too long. ' : '') + log.trim().slice(-1500).replace(/%/g, '%25').replace(/\r?\n/g, '%0A')}`); ok(c); }); // On GitHub the reason shows on the page of the run, without opening the log
    });
    if (code !== 0) bad.push(n); // null: stopped because it took too long
  } finally { await b.stop(); }
}
await Promise.all(Array.from({ length: Math.min(jobs, LIST.length) }, async () => { for (let n; n = todo.shift();) await flow(n).catch(e => { bad.push(n!); console.log(`===== ${kind} ${n} failed:\n${(e as Error).stack}`); }); }));
console.log(`Flows: ${LIST.length}, ${LIST.length - bad.length} passed, at once: ${jobs}, ${Math.round((Date.now() - t0) / 1000)} s${bad.length ? '. Failed: ' + bad.join(', ') : ''}`);
process.exit(bad.length ? 1 : 0);
