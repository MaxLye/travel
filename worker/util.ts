import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { need, str } from '../shared/check.ts';
import { weak } from './weak.ts';
import type { AnyCtx, Arg, Ctx, Db, Env, MysqlDb, Result } from './types.ts';
export { Err, currency, date, need, str } from '../shared/check.ts';

export const now = () => Date.now();
export const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
export const token = (n = 16) => crypto.randomBytes(n).toString('base64url');

// ---------- Passwords ----------
const scrypt = promisify<string, Buffer, number, Buffer>(crypto.scrypt);
export async function hashPass(p: string) { const s = crypto.randomBytes(16); return s.toString('hex') + ':' + (await scrypt(p, s, 64)).toString('hex'); }
export async function checkPass(p: string, h: string) {
  const [s, k] = h.split(':');
  return crypto.timingSafeEqual(await scrypt(p, Buffer.from(s, 'hex'), 64), Buffer.from(k, 'hex'));
}
// The temporary password for a forgotten one, valid for 3 days; leaves out characters that are easy to confuse (0 and o, 1, l and i)
const CLEAR = 'abcdefghjkmnpqrstuvwxyz23456789';
export const TEMP_DAYS = 3, tempPass = () => Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => CLEAR[crypto.randomInt(CLEAR.length)]).join('')).join('-'), tempEnd = () => now() + TEMP_DAYS * 864e5;
// Do the same work when the account does not exist, so the response time does not reveal it
export const DUMMY = '00'.repeat(16) + ':' + '00'.repeat(64);
export const loginKey = (s: string) => s.normalize('NFKC').toLowerCase();

// ---------- Database ----------
// An argument can be newId('table'): the id of the row just added in the same batch
// Only this class is accepted, so data sent by users can never become SQL
export class Raw { sql: string; constructor(sql: string) { this.sql = sql; } }
export const newId = (t: string) => new Raw(`(SELECT max(id) FROM ${t})`);
export const wardId = (key: string) => { if (!/^ward:[\w-]+$/.test(key)) throw new Error('bad key'); return new Raw(`(SELECT id FROM users WHERE login_key='${key}')`); };
export function fill(sql: string, args: Arg[]): [string, (string | number | null)[]] {
  const bind: (string | number | null)[] = []; let i = 0;
  const text = sql.replace(/\?/g, () => { const a = args[i++]; if (a instanceof Raw) return a.sql; bind.push(a); return '?'; });
  return [text, bind];
}
function stmt(d1: D1Database, sql: string, ...args: Arg[]) { const [text, bind] = fill(sql, args); return d1.prepare(text).bind(...bind); }
// Write a list of integers straight into the SQL (all checked to be integers), which avoids the limit on arguments
export const ints = (list: number[]) => list.map(n => { if (!Number.isSafeInteger(n)) throw new Error('not an integer'); return n; }).join(',');
// All SQL must work on both D1 (SQLite) and MySQL. The Node edition's MySQL connection is in server/mysql.ts with the same interface
export const makeDb = (d1: Env['DB']): Db => (d1 as MysqlDb).isMysql ? d1 as MysqlDb : ({
  q: (sql, ...a) => stmt(d1 as D1Database, sql, ...a) as object,
  get: (sql, ...a) => stmt(d1 as D1Database, sql, ...a).first(),
  all: async <T>(sql: string, ...a: Arg[]) => (await stmt(d1 as D1Database, sql, ...a).all<T>()).results,
  run: (sql, ...a) => stmt(d1 as D1Database, sql, ...a).run(),
  batch: (list: unknown) => (d1 as D1Database).batch(list as D1PreparedStatement[]) as Promise<any>, // The whole batch succeeds or none of it; reads all see the same moment
});
// Just the rows of a batch of queries, keeping the type of each statement in order
export const rows = <T extends readonly Result<any>[]>(list: T) => list.map(r => r.results) as { -readonly [K in keyof T]: T[K]['results'] };

// ---------- Input checks ----------
export const password: (v: unknown, login: string) => asserts v is string = (v, login) => { need(typeof v === 'string' && v.length >= 8 && v.length <= 200, 400, 'The password needs at least 8 characters.'); need(!weak(v, login), 400, 'That password is too easy to guess. Please choose another.'); };
export async function readBody(req: Request, max: number): Promise<Buffer> {
  const parts: Uint8Array[] = []; let n = 0;
  if (req.body) for await (const d of req.body as ReadableStream<Uint8Array>) { n += d.length; need(n <= max, 413, 'That’s too large.'); parts.push(d); }
  return Buffer.concat(parts);
}
export async function limit(c: AnyCtx, key: string, max: number, ms: number) { need(await c.var.hub.limit(key, max, ms), 429, 'Too many attempts. Please try again later.'); }
// How much one person can upload per day, so storage cannot be filled up; and one address, so signing up again and again does not get around it
export async function quota(c: Ctx, size: number) { const ip = ipOf(c), ok = await c.var.hub.limit('bytes:' + c.var.user.id, 2e8, 864e5, size) && (!ip || await c.var.hub.limit('bytes-ip:' + ip, 2e9, 864e5, size)); need(ok, 429, 'You’ve uploaded too much today. Please try again tomorrow.'); }
// The visitor's network address: set by Cloudflare in the Cloudflare edition, see server/main.ts for Node; what the visitor writes does not count. A home gets a whole IPv6 range, so only look at the first half
export function ipOf(c: AnyCtx): string {
  const ip = ('CLIENT_IP' in c.env ? c.env.CLIENT_IP : c.req.header('cf-connecting-ip')) || ''; if (!ip.includes(':') || ip.includes('.')) return ip.split(':').at(-1)!;
  const [a, b] = ip.split('::'), h = a.split(':').filter(Boolean), t = (b || '').split(':').filter(Boolean); return [...h, ...(b === undefined ? [] : Array<string>(Math.max(0, 8 - h.length - t.length)).fill('0')), ...t].slice(0, 4).map(x => x.replace(/^0+(?=.)/, '').toLowerCase()).join(':');
}
// Counts kept in memory only, to stop floods of requests; use hub.limit for anything that must last
export function makeBurst() {
  const m = new Map<string, { n: number; until: number }>();
  return (key: string, max: number, ms: number) => {
    const t = Date.now(); let r = m.get(key);
    if (!r || r.until <= t) { if (m.size > 5000) for (const [k, v] of m) if (v.until <= t) m.delete(k); if (m.size > 50000) m.clear(); m.set(key, r = { n: 0, until: t + ms }); }
    return ++r.n <= max;
  };
}
// Sign-ins that are still valid (used to close live connections that signed out or expired)
export async function liveSids(db: Pick<Db, 'all'>, sids: string[]) { const l = [...new Set(sids)].filter(s => /^[0-9a-f]{64}$/.test(s)); return new Set(l.length ? (await db.all<{ token_hash: string }>(`SELECT token_hash FROM sessions WHERE expires_at>? AND token_hash IN (${l.map(s => `'${s}'`).join(',')})`, now())).map(r => r.token_hash) : []); }
// The unique key for things sent after being offline, made by the page. ASCII only: the MySQL column cannot store anything else and it would become a server error
export function keyOf(v: unknown) { const k = str(v, 64, 'key', false); need(/^[\x21-\x7e]*$/.test(k), 400, '“{@name}” isn’t in the right format.', { name: 'key' }); return k || null; }
// Values the browser made (a notification address, a passkey id) that we only look up: anything else cannot be in the database, and MySQL refuses to compare it
export const ascii = (v: unknown) => typeof v === 'string' && /^[\x21-\x7e]*$/.test(v) ? v : '';
// Part of a name, upper and lower case the same. Not LIKE: D1 only takes short patterns, and nothing in q needs escaping this way
export const has = (col: string) => `instr(lower(${col}),?)>0`;
