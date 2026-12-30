// 产生可以灌进「空的」D1 的 SQL：
//   从 Node 版的 MySQL 搬过来：  node --env-file=.env --import tsx scripts/to-d1.ts mysql out.private.sql
//   从 R2 的每日备份还原：      node --import tsx scripts/to-d1.ts 2026-12-25.json.gz out.private.sql
// 之后执行：npm run cf -- d1 execute DB --remote --file out.private.sql
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { TABLES } from '../worker/backup.ts';
import { fileKey } from '../worker/webp.ts';
import type { MessageRow } from '../worker/types.ts';

const [src, out] = process.argv.slice(2);
if (!src || !out) { console.error('用法：node --import tsx scripts/to-d1.ts <mysql|备份档> <输出.private.sql>'); process.exit(1); }
type Value = string | number | null;
let data: Record<string, Record<string, Value>[]>;
if (src === 'mysql') {
  const { openDb } = await import('../server/mysql.ts'), { dbConfig } = await import('../server/config.ts'), db = await openDb(dbConfig(), { schema: false });
  data = Object.fromEntries((await db.batch(TABLES.map(t => db.q<Record<string, Value>>(`SELECT * FROM ${t}`)))).map((r, i) => [TABLES[i], r.results]));
  await db.close();
} else data = JSON.parse(gunzipSync(fs.readFileSync(src)) as unknown as string).tables;
// 换行另外处理，避免工具把一笔资料拆成两半
const lit = (v: Value | undefined) => v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : /[\r\n]/.test(v) ? `replace(replace('${v.replace(/'/g, "''").replace(/\r/g, '\u0001r').replace(/\n/g, '\u0001n')}',char(1)||'r',char(13)),char(1)||'n',char(10))` : `'${v.replace(/'/g, "''")}'`;
const lines: string[] = [];
for (const t of TABLES) for (const r of data[t] || []) lines.push(`INSERT INTO ${t}(${Object.keys(r).join(',')}) VALUES(${Object.values(r).map(lit).join(',')});`);
fs.writeFileSync(out, lines.join('\n') + '\n', { mode: 0o600 });
for (const t of TABLES) if (data[t]?.length) console.log(`${t}: ${data[t].length}`);
const files = [...data.photos.map(p => 'photos/' + p.file), ...(data.messages as unknown as MessageRow[]).filter(m => m.file).map(fileKey)];
if (files.length) console.log(`另有 ${files.length} 个照片／录音要放进 R2（从每日备份还原时，R2 里本来就有）`);
