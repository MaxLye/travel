import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { need, str } from '../shared/check.ts';
import { weak } from './weak.ts';
import type { AnyCtx, Arg, Ctx, Db, Env, MysqlDb, Result } from './types.ts';
export { Err, currency, date, need, str } from '../shared/check.ts';

export const now = () => Date.now();
export const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
export const token = (n = 16) => crypto.randomBytes(n).toString('base64url');

// ---------- 密码 ----------
const scrypt = promisify<string, Buffer, number, Buffer>(crypto.scrypt);
export async function hashPass(p: string) { const s = crypto.randomBytes(16); return s.toString('hex') + ':' + (await scrypt(p, s, 64)).toString('hex'); }
export async function checkPass(p: string, h: string) {
  const [s, k] = h.split(':');
  return crypto.timingSafeEqual(await scrypt(p, Buffer.from(s, 'hex'), 64), Buffer.from(k, 'hex'));
}
// 忘记密码时给的临时密码，3 天内有效；不用容易看错的字（0 和 o、1 和 l、i）
const CLEAR = 'abcdefghjkmnpqrstuvwxyz23456789';
export const TEMP_DAYS = 3, tempPass = () => Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => CLEAR[crypto.randomInt(CLEAR.length)]).join('')).join('-'), tempEnd = () => now() + TEMP_DAYS * 864e5;
// 账号不存在时也照样算一次，回应时间才不会透露账号存不存在
export const DUMMY = '00'.repeat(16) + ':' + '00'.repeat(64);
export const loginKey = (s: string) => s.normalize('NFKC').toLowerCase();

// ---------- 资料库 ----------
// 参数可以是 newId('表名')：同一批次里刚新增那一笔的编号
// 用专属的类别才认，使用者送来的资料不可能变成 SQL
export class Raw { sql: string; constructor(sql: string) { this.sql = sql; } }
export const newId = (t: string) => new Raw(`(SELECT max(id) FROM ${t})`);
export const wardId = (key: string) => { if (!/^ward:[\w-]+$/.test(key)) throw new Error('bad key'); return new Raw(`(SELECT id FROM users WHERE login_key='${key}')`); };
export function fill(sql: string, args: Arg[]): [string, (string | number | null)[]] {
  const bind: (string | number | null)[] = []; let i = 0;
  const text = sql.replace(/\?/g, () => { const a = args[i++]; if (a instanceof Raw) return a.sql; bind.push(a); return '?'; });
  return [text, bind];
}
function stmt(d1: D1Database, sql: string, ...args: Arg[]) { const [text, bind] = fill(sql, args); return d1.prepare(text).bind(...bind); }
// 整数清单直接写进 SQL（已确认都是整数），不受参数数量限制
export const ints = (list: number[]) => list.map(n => { if (!Number.isSafeInteger(n)) throw new Error('not an integer'); return n; }).join(',');
// SQL 一律写成 D1（SQLite）与 MySQL 都看得懂的语法；Node 版的 MySQL 连线在 server/mysql.ts，介面相同
export const makeDb = (d1: Env['DB']): Db => (d1 as MysqlDb).isMysql ? d1 as MysqlDb : ({
  q: (sql, ...a) => stmt(d1 as D1Database, sql, ...a) as object,
  get: (sql, ...a) => stmt(d1 as D1Database, sql, ...a).first(),
  all: async <T>(sql: string, ...a: Arg[]) => (await stmt(d1 as D1Database, sql, ...a).all<T>()).results,
  run: (sql, ...a) => stmt(d1 as D1Database, sql, ...a).run(),
  batch: (list: unknown) => (d1 as D1Database).batch(list as D1PreparedStatement[]) as Promise<any>, // 整批成功或整批取消；读取时整批看到同一时间点
});
// 一批查询的结果，只取资料列；每一句的型别照原本的次序留着
export const rows = <T extends readonly Result<any>[]>(list: T) => list.map(r => r.results) as { -readonly [K in keyof T]: T[K]['results'] };

// ---------- 输入检查 ----------
export const password: (v: unknown, login: string) => asserts v is string = (v, login) => { need(typeof v === 'string' && v.length >= 8 && v.length <= 200, 400, '密码至少 8 个字符'); need(!weak(v, login), 400, '这个密码太容易被猜到，请换一个'); };
export async function readBody(req: Request, max: number): Promise<Buffer> {
  const parts: Uint8Array[] = []; let n = 0;
  if (req.body) for await (const d of req.body as ReadableStream<Uint8Array>) { n += d.length; need(n <= max, 413, '资料太大'); parts.push(d); }
  return Buffer.concat(parts);
}
export async function limit(c: AnyCtx, key: string, max: number, ms: number) { need(await c.var.hub.limit(key, max, ms), 429, '尝试太多次，请稍后再试'); }
// 每人每天能上传的总量，免得储存空间被塞满
export async function quota(c: Ctx, size: number) { need(await c.var.hub.limit('bytes:' + c.var.user.id, 2e8, 864e5, size), 429, '今天上传的档案太多了，请明天再试'); }
// 对方的网络位址：Cloudflare 版由 Cloudflare 填写，Node 版见 server/main.ts，对方自己写的不算。IPv6 一户拿到一整段，所以只看前半
export function ipOf(c: AnyCtx): string {
  const ip = ('CLIENT_IP' in c.env ? c.env.CLIENT_IP : c.req.header('cf-connecting-ip')) || ''; if (!ip.includes(':') || ip.includes('.')) return ip.split(':').at(-1)!;
  const [a, b] = ip.split('::'), h = a.split(':').filter(Boolean), t = (b || '').split(':').filter(Boolean); return [...h, ...(b === undefined ? [] : Array<string>(Math.max(0, 8 - h.length - t.length)).fill('0')), ...t].slice(0, 4).map(x => x.replace(/^0+(?=.)/, '').toLowerCase()).join(':');
}
// 只记在记忆体的计次，挡大量请求；要记得久的用 hub.limit
export function makeBurst() {
  const m = new Map<string, { n: number; until: number }>();
  return (key: string, max: number, ms: number) => {
    const t = Date.now(); let r = m.get(key);
    if (!r || r.until <= t) { if (m.size > 5000) for (const [k, v] of m) if (v.until <= t) m.delete(k); if (m.size > 50000) m.clear(); m.set(key, r = { n: 0, until: t + ms }); }
    return ++r.n <= max;
  };
}
// 还有效的登录（用来断开已登出或过期的即时连线）
export async function liveSids(db: Pick<Db, 'all'>, sids: string[]) { const l = [...new Set(sids)].filter(s => /^[0-9a-f]{64}$/.test(s)); return new Set(l.length ? (await db.all<{ token_hash: string }>(`SELECT token_hash FROM sessions WHERE expires_at>? AND token_hash IN (${l.map(s => `'${s}'`).join(',')})`, now())).map(r => r.token_hash) : []); }
// 离线补送用的唯一编号，由画面产生。只收英文数字：MySQL 那一栏存不了别的，会变成系统出错
export function keyOf(v: unknown) { const k = str(v, 64, 'key', false); need(/^[\x21-\x7e]*$/.test(k), 400, '{@name}格式不正确', { name: 'key' }); return k || null; }
