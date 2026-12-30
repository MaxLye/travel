import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
process.env.DB_CONFIG = process.env.DB_CONFIG_BACKUP;
const { openDb } = await import('../server/mysql.ts'), { dbConfig } = await import('../server/config.ts');

test('MySQL: back up, keep 14 days, restore', async t => {
  const R = fs.mkdtempSync(path.join(os.tmpdir(), 'etb-')), D = path.join(R, 'data'), B = path.join(R, 'bak');
  t.after(() => fs.rmSync(R, { recursive: true, force: true }));
  for (const x of [D, B, D + '/photos', D + '/voice', D + '/chat']) fs.mkdirSync(x);
  fs.writeFileSync(D + '/vapid.json', '{}');
  const db = await openDb(dbConfig());
  await db.run("INSERT INTO users(login,login_key,name,pass,created_at) VALUES('a','a','A','x',1)");
  await db.run("INSERT INTO trip_groups(name,base,rates,owner_id,created_at) VALUES('g','MYR','{}',1,1)");
  await db.run("INSERT INTO expenses(group_id,title,date,amount,currency,payer_id,created_by,created_at,updated_at,client_key) VALUES(1,'t','2026-12-24',1,'MYR',1,1,1,1,'k')");
  const add = async (i: number) => { fs.writeFileSync(`${D}/photos/${i}.jpg`, 'p' + i); await db.run('INSERT INTO photos(expense_id,uploader_id,file,at) VALUES(1,1,?,1)', `${i}.jpg`); };
  for (const [kind, f] of [['voice', 'voice/v.webm'], ['image', 'chat/i.webp']]) { fs.writeFileSync(`${D}/${f}`, 'x'); await db.run("INSERT INTO messages(room,sender_id,kind,file,at) VALUES('g:1',1,?,?,1)", kind, path.basename(f)); }
  const run = (day: string) => spawnSync(process.execPath, ['--import', 'tsx', 'server/backup.ts'], { env: { ...process.env, DATA_DIR: D, BACKUP_DIR: B, BACKUP_DATE: day }, encoding: 'utf8' });
  fs.mkdirSync(B + '/someone else’s folder');
  for (let i = 1; i <= 16; i++) { await add(i); const r = run(`2026-12-${String(i).padStart(2, '0')}`); assert.equal(r.status, 0, r.stderr); }
  const days = fs.readdirSync(B).filter(x => /^\d/.test(x)).sort();
  assert.equal(days.length, 14); assert.equal(days[0], '2026-12-03'); assert.ok(fs.existsSync(B + '/someone else’s folder'));
  assert.equal(fs.statSync(`${B}/2026-12-03/photos/1.jpg`).ino, fs.statSync(`${B}/2026-12-16/photos/1.jpg`).ino); // Shares space
  assert.notEqual(fs.statSync(`${D}/photos/1.jpg`).ino, fs.statSync(`${B}/2026-12-16/photos/1.jpg`).ino); // Not shared with the live files
  for (const f of ['voice/v.webm', 'chat/i.webp']) assert.ok(fs.existsSync(`${B}/2026-12-16/${f}`)); // Recordings and chat photos
  await add(17); assert.equal(run('2026-12-16').status, 0); assert.equal(fs.readdirSync(`${B}/2026-12-16/photos`).length, 17); // Again on the same day
  // A failure must not remove old backups
  fs.renameSync(D + '/vapid.json', D + '/v'); assert.notEqual(run('2026-12-20').status, 0); assert.equal(fs.readdirSync(B).filter(x => /^\d/.test(x)).length, 14); fs.renameSync(D + '/v', D + '/vapid.json');
  fs.rmSync(D + '/photos/5.jpg'); const w = run('2026-12-17'); assert.equal(w.status, 1); assert.match(w.stderr, /5\.jpg/);
  // Really restore it: load the backup, with the triggers as well
  await db.run('DELETE FROM photos');
  const dump = gunzipSync(fs.readFileSync(`${B}/2026-12-16/app.sql.gz`)), c = dbConfig();
  const r = spawnSync('mysql', ['--no-defaults', '-u', c.user, '-S', c.socketPath!, c.database], { input: dump, env: { ...process.env, MYSQL_PWD: c.password }, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
  assert.equal((await db.get<{ n: number }>('SELECT count(*) n FROM photos'))!.n, 17); assert.equal((await db.all('SHOW TRIGGERS')).length, 6);
  await db.close();
});
