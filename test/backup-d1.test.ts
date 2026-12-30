import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { start, type D1Env } from './backend.ts';
import { TABLES } from '../worker/backup.ts';

test('D1: back up, keep 14 days, restore', async t => {
  const b = await start('d1', 3970); t.after(() => b.stop());
  const { DB, FILES } = b.env!, now = Date.now(), body = "He said: 'fine'；\nsecond line\r\nthird line -- 麵 🍜; DROP TABLE users;";
  await DB.batch([
    DB.prepare("INSERT INTO users(login,login_key,name,pass,created_at) VALUES('A','a','甲','x',1)"),
    DB.prepare("INSERT INTO trip_groups(name,base,rates,owner_id,created_at) VALUES('Thailand','MYR','{\"THB\":8.15}',1,1)"),
    DB.prepare('INSERT INTO messages(room,sender_id,kind,body,at) VALUES(?,1,?,?,1)').bind('g:1', 'text', body),
    DB.prepare("INSERT INTO activity(group_id,actor_id,action,entity_id,data,at) VALUES(1,1,'group.create',1,'{}',1)"),
    DB.prepare("INSERT INTO twofa VALUES(1,'ABC',1,5,1)"), DB.prepare("INSERT INTO recovery_codes VALUES(1,'h')"), DB.prepare("INSERT INTO passkeys VALUES('pk',1,'k',3,'internal','Phone',1,NULL)"),
    DB.prepare('INSERT INTO sessions VALUES(?,1,?)').bind('old', now - 1), DB.prepare('INSERT INTO sessions VALUES(?,1,?)').bind('new', now + 1e6),
    DB.prepare('INSERT INTO trash VALUES(?,?)').bind('photos/old.jpg', now - 16 * 864e5), DB.prepare('INSERT INTO trash VALUES(?,?)').bind('photos/recent.jpg', now - 864e5)]);
  for (const f of ['photos/old.jpg', 'photos/recent.jpg', 'photos/keep.jpg', 'backup/other file.txt']) await FILES.put(f, 'x');
  for (let i = 1; i <= 15; i++) await FILES.put(`backup/2026-11-${String(i).padStart(2, '0')}.json.gz`, 'x');
  const r = await fetch(b.url + '/cdn-cgi/handler/scheduled'); assert.equal(r.status, 200, await r.text());
  let keys!: string[]; for (let i = 0; i < 40; i++) { keys = (await FILES.list()).objects.map(o => o.key); if (!keys.includes('photos/old.jpg')) break; await new Promise(x => setTimeout(x, 250)); }
  const days = keys.filter(k => /^backup\/\d/.test(k)).sort();
  assert.equal(days.length, 14, b.log()); assert.equal(days[0], 'backup/2026-11-03.json.gz'); assert.ok(keys.includes('backup/other file.txt'));
  assert.ok(keys.includes('photos/recent.jpg') && keys.includes('photos/keep.jpg') && !keys.includes('photos/old.jpg'));
  // Really restore it: backup → SQL → a new database, compared row by row
  const gz = Buffer.from(await (await FILES.get(days.at(-1)!))!.arrayBuffer()), file = path.join(b.dir, 'b.json.gz'), sql = path.join(b.dir, 'r.private.sql'), fresh = path.join(b.dir, 'fresh');
  fs.writeFileSync(file, gz); const saved: Record<string, any[]> = JSON.parse(String(gunzipSync(gz))).tables;
  assert.deepEqual(saved.sessions.map(s => s.token_hash), ['new']); assert.equal(saved.messages[0].body, body);
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/to-d1.ts', file, sql]);
  const w = (...a: string[]) => execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'd1', ...a, '--local', '--persist-to', fresh], { env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' }, stdio: 'pipe' });
  w('migrations', 'apply', 'DB'); w('execute', 'DB', '--file', sql);
  const { getPlatformProxy } = await import('wrangler'), px = await getPlatformProxy<D1Env>({ persist: { path: path.join(fresh, 'v3') } });
  for (const x of TABLES) assert.deepEqual((await px.env.DB.prepare(`SELECT * FROM ${x}`).all()).results, saved[x], x);
  await px.dispose();
});
