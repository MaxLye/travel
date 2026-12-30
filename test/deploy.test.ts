import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// A fake wrangler records what would be run, so nothing connects to Cloudflare
test('deploying: the first time creates everything, later only updates', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'etd-')), fake = path.join(dir, 'w.cjs'), logFile = path.join(dir, 'log'), state = path.join(dir, 'state'), out = path.join(dir, 'deploy.jsonc'); // Must not touch the real wrangler.deploy.jsonc
  fs.writeFileSync(fake, `const fs=require('fs'),a=process.argv.slice(2),k=a.join(' '),S=${JSON.stringify(state)},s=fs.existsSync(S)?JSON.parse(fs.readFileSync(S)):{};
fs.appendFileSync(${JSON.stringify(logFile)},k+'\\n');
if(k==='d1 list --json')console.log(JSON.stringify(s.db?[{name:'other',uuid:'zzz'},{name:'easy-travel',uuid:'abc-123'}]:[]));
if(k.startsWith('d1 create'))s.db=1; if(k.startsWith('r2 bucket info')&&!s.r2)process.exitCode=1; if(k.startsWith('r2 bucket create'))s.r2=1;
if(k.startsWith('secret list'))console.log(JSON.stringify([...(s.keys?['VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY']:[]),].map(name=>({name}))));
if(k.startsWith('secret bulk')){const v=JSON.parse(fs.readFileSync(0,'utf8'));if(v.VAPID_PRIVATE_KEY.length!==43||v.VAPID_PUBLIC_KEY.length!==87)process.exitCode=1;s.keys=1}
fs.writeFileSync(S,JSON.stringify(s));`);
  const run = (env: Record<string, string>) => { fs.rmSync(logFile, { force: true }); const r = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/deploy.ts'], { encoding: 'utf8', env: { PATH: process.env.PATH, WRANGLER_JS: fake, DEPLOY_CONFIG: out, DIST: dir, CLOUDFLARE_API_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'a', ...env } }); return { r, log: fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '' }; };
  const cfg = () => fs.readFileSync(out, 'utf8');
  try {
    let x = run({ APP_DOMAIN: 'travel.example.com' }); assert.equal(x.r.status, 0, x.r.stderr);
    for (const s of ['d1 create easy-travel', 'r2 bucket create easy-travel', 'd1 migrations apply DB --remote', 'deploy --config', 'secret bulk']) assert.ok(x.log.includes(s), s);
    assert.ok(x.log.indexOf('migrations apply') < x.log.indexOf('deploy --config')); assert.match(cfg(), /abc-123/); assert.match(cfg(), /"pattern": "travel.example.com", "custom_domain": true/);
    x = run({}); assert.equal(x.r.status, 0, x.r.stderr); for (const s of ['create', 'secret bulk']) assert.ok(!x.log.includes(s), s); assert.doesNotMatch(cfg(), /routes|GOOGLE|"vars"/);
    const K = 'AIza' + 'x'.repeat(35); x = run({ APP_DOMAIN: 'travel.example.com', GOOGLE_MAPS_KEY: K }); assert.equal(x.r.status, 0, x.r.stderr); assert.deepEqual(JSON.parse(cfg().match(/"vars": (\{[^}]*\})/)![1]), { VAPID_SUBJECT: 'https://travel.example.com', PUBLIC_URL: 'https://travel.example.com', GOOGLE_MAPS_KEY: K }); assert.ok(!(x.r.stdout + x.r.stderr).includes(K)); // Keys only go into the settings and are never shown
    assert.equal(run({ GOOGLE_MAPS_KEY: 'x"}' }).r.status, 1);
    // The host's settings are passed along; a mistake stops the deploy
    x = run({ KEEP_PHOTOS: '90d', CURRENCIES: 'BND', TIMEZONE: ' ' }); assert.equal(x.r.status, 0, x.r.stderr); assert.deepEqual(JSON.parse(cfg().match(/"vars": (\{[^}]*\})/)![1]!), { KEEP_PHOTOS: '90d', CURRENCIES: 'BND' });
    for (const bad of [{ KEEP_CHAT: '3 years' }, { TIMEZONE: 'Mars/One' }, { DEFAULT_CURRENCY: 'PKR' }] as Record<string, string>[]) { x = run(bad); assert.equal(x.r.status, 1); assert.equal(x.log, ''); assert.match(x.r.stderr, new RegExp(Object.keys(bad)[0]!)); }
    // Your own domain is written into the security headers, and replaced when it changes
    fs.writeFileSync(path.join(dir, '_headers'), fs.readFileSync('public/_headers')); for (const d of ['a.example.com', 'b.example.com']) assert.equal(run({ APP_DOMAIN: d }).r.status, 0); assert.match(fs.readFileSync(path.join(dir, '_headers'), 'utf8'), /connect-src 'self' wss:\/\/b\.example\.com(?! wss)/);
    assert.equal(run({ CLOUDFLARE_API_TOKEN: '' }).r.status, 1); assert.equal(run({ APP_DOMAIN: 'https://x.com/' }).r.status, 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
