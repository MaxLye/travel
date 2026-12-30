// When the dev site serves the source directly: only code the page uses can be reached, with the same security headers as the live site
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

interface Page { s?: number; h: http.IncomingHttpHeaders; b: string }
test('dev page: does not serve server code or system files', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'etu-')), P = 3992; let log = '';
  const p = spawn(process.execPath, ['--import', 'tsx', 'node_modules/vite/bin/vite.js', '--configLoader', 'native', '--port', String(P)], { env: { ...process.env, VITE_CACHE: dir, VITE_HOST: 'travel.example.com' }, stdio: ['ignore', 'pipe', 'pipe'] }); for (const s of [p.stdout, p.stderr]) s.on('data', d => { log += d; });
  t.after(() => { p.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  // Send it with plain http, so ../ in the address is not tidied away first
  const get = (u: string, host = 'localhost:' + P) => new Promise<Page>((ok, no) => http.get({ host: '127.0.0.1', port: P, path: u, headers: { host } }, r => { let b = ''; r.on('data', d => { b += d; }); r.on('end', () => ok({ s: r.statusCode, h: r.headers, b })); }).on('error', no));
  for (let i = 0; ; i++) { try { if ((await get('/')).s === 200) break; } catch { /* not up yet */ } if (i > 80) throw new Error(log); await new Promise(r => setTimeout(r, 250)); }
  const home = await get('/g/1/map'); assert.equal(home.s, 200); assert.match(home.b, /src\/main\.ts/); assert.match(home.h['content-security-policy'] as string, /default-src 'self'/); assert.equal(home.h['x-content-type-options'], 'nosniff'); assert.doesNotMatch(home.b, /<script(?![^>]*src=)/); // No script written inside the page, which the CSP would block
  assert.equal((await get('/', 'travel.example.com')).s, 200); assert.equal((await get('/', 'evil.example')).s, 403); for (const u of ['/src/main.ts', '/shared/place.ts', '/src/App.vue']) assert.equal((await get(u)).s, 200, u);
  const bad = ['/worker/app.ts', '/server/mysql.ts', '/server/config.ts', '/package.json', '/vite.config.ts', '/wrangler.jsonc', '/.git/config', '/test/backend.ts', '/etc/passwd'].flatMap(u => [u, ...['?raw', '?import&raw', '?url', '?raw??', '?.svg?.wasm?init', '?import&raw??', '?inline&import'].map(q => u + q), '/@fs' + path.join(process.cwd(), u), '/@fs' + path.join(process.cwd(), u) + '?import&raw??', '/src/../..' + u, '/src/%2e%2e' + u]).concat('/@fs/etc/passwd', '/@fs/etc/passwd?raw', '/@fs/etc/passwd?import&raw??', '/@fs/etc/passwd?.svg?.wasm?init', '/@fs//etc/passwd', '/..%2f..%2f..%2f..%2fetc/passwd');
  for (const u of bad) { const r = await get(u); assert.ok(!/root:x:|new Hono|DB_PASSWORD|createPool|"dependencies"|defineConfig\(|d1_databases|\[core\]|mkdtempSync/.test(r.b), `${u} → ${r.s} ${r.b.slice(0, 120)}`); }
});
