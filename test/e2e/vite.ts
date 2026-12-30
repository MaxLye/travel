// Opens a dev page (running the code under development) connected to the test backend; port is the backend's
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process';
export async function dev(port: number) {
  const V = port + 60, url = 'http://localhost:' + V, cache = fs.mkdtempSync(path.join(os.tmpdir(), 'etn-'));
  const p = spawn(process.execPath, ['--import', 'tsx', 'node_modules/vite/bin/vite.js', '--configLoader', 'native', '--port', String(V)], { env: { ...process.env, VITE_CACHE: cache, API: 'http://127.0.0.1:' + port }, stdio: 'ignore' });
  const stop = () => { p.kill(); fs.rmSync(cache, { recursive: true, force: true }); };
  process.once('exit', stop); process.once('SIGTERM', () => process.exit(143)); // Stop it even if the test is interrupted or times out
  for (let i = 0; ; i++) { if (await fetch(url).then(r => r.ok, () => false)) return { url, stop }; if (i > 80) { stop(); throw new Error('the page did not start'); } await new Promise(r => setTimeout(r, 150)); }
}
