// 开一个 dev 画面（直接跑开发中的程式码），接到测试后端；port 是后端的
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process';
export async function dev(port: number) {
  const V = port + 60, url = 'http://localhost:' + V, cache = fs.mkdtempSync(path.join(os.tmpdir(), 'etn-'));
  const p = spawn(process.execPath, ['--import', 'tsx', 'node_modules/vite/bin/vite.js', '--configLoader', 'native', '--port', String(V)], { env: { ...process.env, VITE_CACHE: cache, API: 'http://127.0.0.1:' + port }, stdio: 'ignore' });
  const stop = () => { p.kill(); fs.rmSync(cache, { recursive: true, force: true }); };
  process.once('exit', stop); process.once('SIGTERM', () => process.exit(143)); // 测试中断或超时也要收掉
  for (let i = 0; ; i++) { if (await fetch(url).then(r => r.ok, () => false)) return { url, stop }; if (i > 80) { stop(); throw new Error('画面没有起来'); } await new Promise(r => setTimeout(r, 150)); }
}
