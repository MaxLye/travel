// 浏览器测试：node --import tsx test/e2e/run.ts <d1|mysql> <截图资料夹>；每个流程各用自己的后端；ONLY=main,lang 只跑其中几个，JOBS=2 改同时跑几个（预设看电脑有几核，全部一起开会慢到超时）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { makeDb } from '../../worker/util.ts';
import { start } from '../backend.ts';
const [, , kind, out] = process.argv, confs = (process.env.DB_CONFIGS || '').split(' '), ALL = ['main', 'split-photo', 'theme', 'security', 'convert', 'dialog', 'lang', 'drop', 'offline', 'sync', 'alias', 'reply', 'pin', 'album', 'close', 'people', 'map', 'spots', 'using', 'avatar', 'dms', 'circles', 'admin', 'guide', 'touch', 'trip', 'lock', 'repay', 'photos', 'reset'], LIST = process.env.ONLY ? process.env.ONLY.split(',') : ALL, base = kind === 'd1' ? 3900 : 3920;
fs.mkdirSync(out, { recursive: true });
const jobs = Number(process.env.JOBS) || Math.max(2, os.availableParallelism() - 2), todo = [...LIST], bad: string[] = [], t0 = Date.now();
async function flow(n: string) {
  const i = ALL.indexOf(n), b = await start(kind, base + i, confs[i] ? { DB_CONFIG: confs[i] } : {});
  try {
    const code = await new Promise<number | null>(ok => {
      let log = ''; const p = spawn(process.execPath, ['--import', 'tsx', path.join(import.meta.dirname, n + '.ts'), String(base + i), out], { timeout: 90000, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], env: { ...process.env, LC_ALL: 'C.UTF-8' } }); // 语言环境不是 UTF-8 时，Chrome 存不了中文档名
      p.on('message', async login => { await makeDb(b.db).run('UPDATE users SET admin=1 WHERE login=?', String(login)); p.send('ok'); }); // 站长只能在服务器上设定，流程里要用时请这边代改
      for (const s of [p.stdout!, p.stderr!]) s.on('data', d => { log += d; });
      p.on('close', c => { console.log(`===== ${kind} ${n}：${c === 0 ? '通过' : '失败'}\n${log}`); if (c) console.log(b.log().slice(-1500)); ok(c); });
    });
    if (code) bad.push(n);
  } finally { await b.stop(); }
}
await Promise.all(Array.from({ length: Math.min(jobs, LIST.length) }, async () => { for (let n; n = todo.shift();) await flow(n).catch(e => { bad.push(n!); console.log(`===== ${kind} ${n}：失败\n${(e as Error).stack}`); }); }));
console.log(`一共 ${LIST.length} 个流程，${LIST.length - bad.length} 个通过，同时跑 ${jobs} 个，${Math.round((Date.now() - t0) / 1000)} 秒${bad.length ? '。失败：' + bad.join('、') : ''}`);
process.exit(bad.length ? 1 : 0);
