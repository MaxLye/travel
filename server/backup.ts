// Daily backup: database, receipt photos, recordings and push keys. With BACKUP_DIR set, the server runs it every day; to back up right now, run npm run backup
// One folder per day, keeping the newest KEEP. Photos and recordings that have not changed share space through hard links.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createGzip, createGunzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import os from 'node:os';
import { openDb } from './mysql.ts';
import { dbConfig } from './config.ts';
import { CONFIG_KEYS, useEnv } from '../worker/config.ts';
import { fileKey } from '../worker/webp.ts';
import { dayOf } from '../shared/keep.ts';

const DATA = process.env.DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const DEST = process.env.BACKUP_DIR || '';
if (!DEST) throw new Error('BACKUP_DIR (where to put backups) is not set. See .env.example');
const KEEP = Number(process.env.BACKUP_KEEP || 14);
if (!Number.isInteger(KEEP) || KEEP < 1) throw new Error('BACKUP_KEEP must be a whole number greater than 0');
const DAY = /^\d{4}-\d\d-\d\d$/;
useEnv(Object.fromEntries(CONFIG_KEYS.map(k => [k, process.env[k]])));
const today = process.env.BACKUP_DATE || dayOf(Date.now());
if (!DAY.test(today)) throw new Error('Invalid date');

fs.mkdirSync(DEST, { recursive: true, mode: 0o700 });
if (!fs.existsSync(DATA)) throw new Error(`Can’t find the folder ${DATA}`);
const days = () => fs.readdirSync(DEST).filter(x => DAY.test(x)).sort();
const prev = days().filter(x => x < today).at(-1);
const tmp = path.join(DEST, '.tmp'), out = path.join(DEST, today), old = path.join(DEST, '.old');
for (const x of [tmp, old]) fs.rmSync(x, { recursive: true, force: true });
fs.mkdirSync(tmp, { mode: 0o700 });

// Database: mysqldump gives a consistent snapshot. Live locations (places) are left out, because they must not be findable after sharing stops; an empty table is created again on the first start after a restore. The password goes into a temporary file only we can read, so it never shows in the process list
const cfg = dbConfig(), q = (v: string | undefined) => '"' + String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
const auth = fs.mkdtempSync(path.join(os.tmpdir(), 'etb-')), cnf = path.join(auth, 'my.cnf'), sql = path.join(tmp, 'app.sql.gz');
try {
  fs.writeFileSync(cnf, `[client]\nuser=${q(cfg.user)}\npassword=${q(cfg.password)}\n${cfg.socketPath ? `socket=${q(cfg.socketPath)}` : `host=${q(cfg.host)}\nport=${cfg.port}`}\n`, { mode: 0o600 });
  const p = spawn('mysqldump', [`--defaults-file=${cnf}`, '--single-transaction', '--no-tablespaces', '--set-gtid-purged=OFF', '--default-character-set=utf8mb4', '--triggers', `--ignore-table=${cfg.database}.places`, cfg.database], { stdio: ['ignore', 'pipe', 'inherit'] });
  const done = new Promise<void>((ok, no) => { p.on('error', no); p.on('close', c => c ? no(new Error(`mysqldump failed (code ${c})`)) : ok()); });
  await Promise.all([done, pipeline(p.stdout, createGzip(), fs.createWriteStream(sql, { mode: 0o600 }))]);
} finally { fs.rmSync(auth, { recursive: true, force: true }); }
let end = '';
for await (const c of fs.createReadStream(sql).pipe(createGunzip())) end = (end + c).slice(-200);
if (!end.includes('-- Dump completed')) throw new Error('The database in the backup is incomplete');
fs.copyFileSync(path.join(DATA, 'vapid.json'), path.join(tmp, 'vapid.json'));

let copied = 0, linked = 0; // Avatars are not backed up: a replaced picture must not be findable. After a restore, missing ones show the initials
for (const dir of ['photos', 'voice', 'chat']) {
  fs.mkdirSync(path.join(tmp, dir), { mode: 0o700 });
  for (const f of fs.existsSync(path.join(DATA, dir)) ? fs.readdirSync(path.join(DATA, dir)) : []) {
    const from = path.join(DATA, dir, f), to = path.join(tmp, dir, f), had = prev && path.join(DEST, prev, dir, f);
    try {
      if (had && fs.existsSync(had) && fs.statSync(had).size === fs.statSync(from).size) { fs.linkSync(had, to); linked++; }
      else { fs.copyFileSync(from, to); copied++; }
    } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; } // A photo removed while the backup was running
  }
}

// Check that every file recorded in the database is in the backup
const db = await openDb(cfg, { schema: false });
const files = [...(await db.all<{ file: string }>('SELECT file FROM photos')).map(r => 'photos/' + r.file), ...(await db.all<{ kind: string; file: string }>('SELECT kind,file FROM messages WHERE file IS NOT NULL')).map(fileKey)];
const lost = files.filter(f => !fs.existsSync(path.join(tmp, f)) && !fs.existsSync(path.join(DATA, f)));
const n = (await db.get<{ u: number; e: number }>('SELECT (SELECT count(*) FROM users) u,(SELECT count(*) FROM expenses) e'))!;
await db.close();

// Running again on the same day replaces that day's copy; old ones are removed only after everything worked
if (fs.existsSync(out)) fs.renameSync(out, old);
fs.renameSync(tmp, out);
fs.rmSync(old, { recursive: true, force: true });
const drop = days().slice(0, -KEEP);
for (const x of drop) fs.rmSync(path.join(DEST, x), { recursive: true });
console.log(`Backup finished ${out}: accounts ${n.u}, expenses ${n.e}, files copied ${copied}, files reused ${linked}, old backups removed ${drop.length}`);
if (lost.length) { console.error(`Warning: ${lost.length} files are already missing from the data folder, for example ${lost[0]}`); process.exitCode = 1; }
