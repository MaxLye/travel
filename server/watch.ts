// The backend during development: restarts whenever worker/, shared/ or server/ changes (npm run dev).
// If it exits with an error halfway through an edit, try again on the next change or every 3 seconds
import fs from 'node:fs';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
const ROOT = path.join(import.meta.dirname, '..');
let child: ChildProcess | null = null, changed = false, stopping = false, timer: NodeJS.Timeout | undefined;
const soon = (ms: number) => { clearTimeout(timer); timer = setTimeout(run, ms); };
function run() {
  child = spawn(process.execPath, [...process.execArgv, 'server/main.ts'], { cwd: ROOT, stdio: 'inherit' });
  child.on('exit', () => { child = null; if (stopping) process.exit(0); soon(changed ? 0 : 3000); changed = false; });
}
let wait: NodeJS.Timeout | undefined; const restart = () => { clearTimeout(wait); wait = setTimeout(() => { if (child) { changed = true; child.kill(); } else soon(0); }, 200); };
for (const d of ['worker', 'shared', 'server']) fs.watch(path.join(ROOT, d), { recursive: true }, (_, f) => { if (/\.ts$/.test(f || '')) restart(); });
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { stopping = true; clearTimeout(timer); clearTimeout(wait); child ? child.kill() : process.exit(0); });
run();
