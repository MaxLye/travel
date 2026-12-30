// 每日备份：资料库、收据照片、录音、推播金钥。有设定 BACKUP_DIR 的话，伺服器每天会自己跑；要马上备份就执行 npm run backup
// 每天一个资料夹，保留最近 KEEP 份；没变动的照片和录音用硬链接共用空间。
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
if (!DEST) throw new Error('还没设定 BACKUP_DIR（备份要放在哪里），请看 .env.example');
const KEEP = Number(process.env.BACKUP_KEEP || 14);
if (!Number.isInteger(KEEP) || KEEP < 1) throw new Error('BACKUP_KEEP 必须是大于 0 的整数');
const DAY = /^\d{4}-\d\d-\d\d$/;
useEnv(Object.fromEntries(CONFIG_KEYS.map(k => [k, process.env[k]])));
const today = process.env.BACKUP_DATE || dayOf(Date.now());
if (!DAY.test(today)) throw new Error('日期不正确');

fs.mkdirSync(DEST, { recursive: true, mode: 0o700 });
if (!fs.existsSync(DATA)) throw new Error(`找不到资料夹 ${DATA}`);
const days = () => fs.readdirSync(DEST).filter(x => DAY.test(x)).sort();
const prev = days().filter(x => x < today).at(-1);
const tmp = path.join(DEST, '.tmp'), out = path.join(DEST, today), old = path.join(DEST, '.old');
for (const x of [tmp, old]) fs.rmSync(x, { recursive: true, force: true });
fs.mkdirSync(tmp, { mode: 0o700 });

// 资料库：用 mysqldump 取得一致的快照。即时位置（places）不备份，停止分享后不该还找得到；还原后启动时会自动建回空的表。密码写进只有自己能读的临时文件，不会出现在程序列表
const cfg = dbConfig(), q = (v: string | undefined) => '"' + String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
const auth = fs.mkdtempSync(path.join(os.tmpdir(), 'etb-')), cnf = path.join(auth, 'my.cnf'), sql = path.join(tmp, 'app.sql.gz');
try {
  fs.writeFileSync(cnf, `[client]\nuser=${q(cfg.user)}\npassword=${q(cfg.password)}\n${cfg.socketPath ? `socket=${q(cfg.socketPath)}` : `host=${q(cfg.host)}\nport=${cfg.port}`}\n`, { mode: 0o600 });
  const p = spawn('mysqldump', [`--defaults-file=${cnf}`, '--single-transaction', '--no-tablespaces', '--set-gtid-purged=OFF', '--default-character-set=utf8mb4', '--triggers', `--ignore-table=${cfg.database}.places`, cfg.database], { stdio: ['ignore', 'pipe', 'inherit'] });
  const done = new Promise<void>((ok, no) => { p.on('error', no); p.on('close', c => c ? no(new Error(`mysqldump 失败（代码 ${c}）`)) : ok()); });
  await Promise.all([done, pipeline(p.stdout, createGzip(), fs.createWriteStream(sql, { mode: 0o600 }))]);
} finally { fs.rmSync(auth, { recursive: true, force: true }); }
let end = '';
for await (const c of fs.createReadStream(sql).pipe(createGunzip())) end = (end + c).slice(-200);
if (!end.includes('-- Dump completed')) throw new Error('备份的资料库不完整');
fs.copyFileSync(path.join(DATA, 'vapid.json'), path.join(tmp, 'vapid.json'));

let copied = 0, linked = 0; // 头像不备份：换掉的旧图不该还找得到，还原后没有档案的就显示名字缩写
for (const dir of ['photos', 'voice', 'chat']) {
  fs.mkdirSync(path.join(tmp, dir), { mode: 0o700 });
  for (const f of fs.existsSync(path.join(DATA, dir)) ? fs.readdirSync(path.join(DATA, dir)) : []) {
    const from = path.join(DATA, dir, f), to = path.join(tmp, dir, f), had = prev && path.join(DEST, prev, dir, f);
    try {
      if (had && fs.existsSync(had) && fs.statSync(had).size === fs.statSync(from).size) { fs.linkSync(had, to); linked++; }
      else { fs.copyFileSync(from, to); copied++; }
    } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; } // 备份途中刚被移除的照片
  }
}

// 检查资料库里记录的档案都在备份里
const db = await openDb(cfg, { schema: false });
const files = [...(await db.all<{ file: string }>('SELECT file FROM photos')).map(r => 'photos/' + r.file), ...(await db.all<{ kind: string; file: string }>('SELECT kind,file FROM messages WHERE file IS NOT NULL')).map(fileKey)];
const lost = files.filter(f => !fs.existsSync(path.join(tmp, f)) && !fs.existsSync(path.join(DATA, f)));
const n = (await db.get<{ u: number; e: number }>('SELECT (SELECT count(*) FROM users) u,(SELECT count(*) FROM expenses) e'))!;
await db.close();

// 同一天重跑会换成最新的；全部成功后才清掉旧的
if (fs.existsSync(out)) fs.renameSync(out, old);
fs.renameSync(tmp, out);
fs.rmSync(old, { recursive: true, force: true });
const drop = days().slice(0, -KEEP);
for (const x of drop) fs.rmSync(path.join(DEST, x), { recursive: true });
console.log(`备份完成 ${out}：账号 ${n.u}、账目 ${n.e}、新复制 ${copied} 个档案、沿用 ${linked} 个，清掉旧备份 ${drop.length} 份`);
if (lost.length) { console.error(`注意：有 ${lost.length} 个档案在原资料夹就找不到，例如 ${lost[0]}`); process.exitCode = 1; }
