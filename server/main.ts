// 自己架设用的伺服器：Node + MySQL，照片等档案放在 DATA_DIR。跟 Cloudflare 版用同一套程式（worker/），差别只在这个资料夹
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { WebSocketServer, type WebSocket } from 'ws';
import { app } from '../worker/app.ts';
import { CONFIG_KEYS, useEnv } from '../worker/config.ts';
import { expire } from '../worker/expire.ts';
import { dayOf } from '../shared/keep.ts';
import { liveSids, makeBurst, sha } from '../worker/util.ts';
import { dbConfig } from './config.ts';
import { openDb } from './mysql.ts';
import type { HubEvent } from '../shared/types.ts';
import type { Files, LocalHub } from '../worker/types.ts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), DIST = path.join(ROOT, 'dist');
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data'), PORT = Number(process.env.PORT || 3108), HOST = process.env.HOST || '127.0.0.1', PUBLIC_URL = (process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
if (PUBLIC_URL && !/^https?:\/\/[^/]+$/.test(PUBLIC_URL)) throw new Error(`PUBLIC_URL=${PUBLIC_URL} 不正确：要写成 https://travel.example.com，后面不要有别的`);
const PROXY = /^(1|true|yes|on)$/i.test(process.env.TRUST_PROXY || ''); // 前面有反向代理：访客的位址与 https 看它带来的标头
const settings = Object.fromEntries(CONFIG_KEYS.map(k => [k, process.env[k]])); useEnv(settings); // 设定写错的话，一开始就停下来说哪里错
for (const d of ['photos', 'voice', 'chat', 'avatar']) fs.mkdirSync(path.join(DATA, d), { recursive: true, mode: 0o700 });
const db = await openDb(dbConfig());

const vapidFile = path.join(DATA, 'vapid.json');
if (!fs.existsSync(vapidFile)) { const k = crypto.createECDH('prime256v1'); k.generateKeys(); fs.writeFileSync(vapidFile, JSON.stringify({ publicKey: k.getPublicKey('base64url'), privateKey: Buffer.from(k.getPrivateKey('hex').padStart(64, '0'), 'hex').toString('base64url') }), { mode: 0o600 }); }
const vapid = JSON.parse(fs.readFileSync(vapidFile, 'utf8'));

// 与 R2 相同的介面
const at = (key: string) => { const f = path.join(DATA, path.normalize(key)); if (!f.startsWith(DATA + path.sep)) throw new Error('bad key'); return f; };
const FILES: Files = {
  put: (key, body) => fs.promises.writeFile(at(key), body as Uint8Array | string, { mode: 0o600 }),
  get: async key => { try { const b = await fs.promises.readFile(at(key)); return { body: b, size: b.length }; } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; } },
  delete: async keys => { for (const k of [keys].flat()) await fs.promises.rm(at(k), { force: true }); },
};

// 与 Durable Object 版相同的介面（见 worker/hub.ts）
interface Sock extends WebSocket { uid: number; sid: string; exp: number; view: string | null } // 每条连线记着的资料
class Hub implements LocalHub {
  declare fetch: LocalHub['fetch']; // 这里没有：即时连线在下面的 upgrade 就接走了
  tail: Promise<unknown> = Promise.resolve(); socks = new Map<number, Set<Sock>>(); uses = new Map<string, [number, number][]>(); checked = 0; burst = makeBurst();
  serial<T>(fn: () => Promise<T>): Promise<T> { const r = this.tail.then(fn); this.tail = r.catch(() => {}); return r; }
  add(ws: Sock, uid: number, sid: string, exp: number) {
    Object.assign(ws, { uid, sid, exp, view: null });
    const mine = this.socks.get(uid); if (mine?.size! >= 20) [...mine!][0].close(4001);
    if (!this.socks.has(uid)) this.socks.set(uid, new Set());
    this.socks.get(uid)!.add(ws);
    ws.on('message', d => { const s = String(d); if (s === 'ping') return ws.send('pong'); try { const v = JSON.parse(s); if (v.t === 'view') ws.view = typeof v.room === 'string' ? v.room : null; } catch { /* 忽略 */ } });
    ws.on('error', () => {});
    ws.on('close', () => { const s = this.socks.get(uid); s?.delete(ws); if (!s?.size) this.socks.delete(uid); });
  }
  async prune() { const t = Date.now(); if (t - this.checked < 3e5) return; this.checked = t; const all = [...this.socks.values()].flatMap(s => [...s]), live = await liveSids(db, all.map(w => w.sid)); for (const w of all) if (!live.has(w.sid)) w.close(4001); }
  async emit(uids: number[], ev: HubEvent) { await this.prune(); const s = JSON.stringify(ev), t = Date.now(); for (const u of new Set(uids)) for (const w of this.socks.get(u) || []) if (w.exp <= t) w.close(4001); else if (w.readyState === 1) w.send(s); }
  viewers(room: string) { return [...this.socks.values()].flatMap(s => [...s]).filter(w => w.view === room).map(w => w.uid); }
  drop(uid: number, test: (w: Sock) => boolean) { for (const w of this.socks.get(uid) || []) if (test(w)) w.close(4001); }
  dropSession(uid: number, sid: string) { this.drop(uid, w => w.sid === sid); }
  dropOthers(uid: number, sid: string | null) { this.drop(uid, w => w.sid !== sid); }
  limit(key: string, max: number, ms: number, n = 1) { const t = Date.now(), h = (this.uses.get(key) || []).filter(x => x[0] > t); if (h.reduce((a, x) => a + x[1], n) > max) return false; h.push([t + ms, n]); this.uses.set(key, h); return true; }
  clearLimit(key: string) { this.uses.delete(key); }
}
const hub = new Hub();
const env = { ...settings, DB: db, FILES, LOCAL_HUB: hub, GOOGLE_MAPS_KEY: process.env.GOOGLE_MAPS_KEY?.trim(), VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey, VAPID_SUBJECT: process.env.VAPID_SUBJECT || (PUBLIC_URL.startsWith('https') ? PUBLIC_URL : undefined) };
const ctx = { waitUntil: (p: Promise<unknown>) => { p.catch(e => console.error(e)); }, passThroughOnException() {} } as ExecutionContext;

// 没写 PUBLIC_URL 时，看反向代理说访客是不是用 https 打开的
type Head = (k: string) => string | undefined;
const last = (s?: string) => s?.split(',').at(-1)!.trim() || '';
const urlOf = (h: Head) => PUBLIC_URL || (PROXY && last(h('x-forwarded-proto')) === 'https' ? 'https://' + h('host') : '');
// 访客的位址，用来挡乱试密码。没设 TRUST_PROXY 就不相信标头，因为谁都能自己写
let warned = false;
function ipFrom(h: Head, peer = '') {
  if (PROXY) return h('x-real-ip')?.trim() || last(h('x-forwarded-for')); // 都没带来就不知道是谁，不能把反向代理当成访客
  if (!warned && h('x-forwarded-for')) { warned = true; console.warn('注意：收到反向代理带来的标头，但没有设定 TRUST_PROXY=1，所有访客会被当成同一个人来计算次数'); }
  return peer;
}

// 画面档案：Cloudflare 版由它提供，这里照 public/_headers 送出相同的设定（Docker 映像里只有建置后的 dist，内容一样）
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm' };
const rules: [string, Record<string, string>][] = []; for (const l of fs.readFileSync([path.join(ROOT, 'public/_headers'), path.join(DIST, '_headers')].find(fs.existsSync)!, 'utf8').split('\n')) { if (/^\//.test(l)) rules.push([l.trim(), {}]); else if (/^\s+\S/.test(l)) { const i = l.indexOf(':'); rules.at(-1)![1][l.slice(0, i).trim()] = l.slice(i + 1).trim(); } }
if (PUBLIC_URL) for (const [, v] of rules) for (const k in v) v[k] = v[k]!.replace("connect-src 'self'", `connect-src 'self' ${PUBLIC_URL.replace(/^http/, 'ws')}`); // 旧的浏览器不会把即时连线算进 'self'
function asset(p: string) {
  let f = path.join(DIST, path.normalize(p));
  if (!f.startsWith(DIST + path.sep) || p === '/_headers' || !fs.existsSync(f) || !fs.statSync(f).isFile()) { if (path.extname(p)) return new Response('404', { status: 404 }); f = path.join(DIST, 'index.html'); }
  const h: Record<string, string> = { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' };
  for (const [r, v] of rules) if (r.endsWith('*') ? p.startsWith(r.slice(0, -1)) : r === p) Object.assign(h, v);
  return new Response(fs.readFileSync(f), { headers: h });
}
// 档案太大时没收完就回应，要告诉对方这条连线不能再用
const reply = async (r: Response | Promise<Response>) => { const x = await r; if (x.status === 413) x.headers.set('Connection', 'close'); return x; };
const server = serve({ port: PORT, hostname: HOST, fetch: (req, { incoming }) => {
  let p: string; try { p = decodeURI(new URL(req.url).pathname); } catch { return new Response('400', { status: 400 }); }
  if (!p.startsWith('/api/')) return asset(p); const h: Head = k => req.headers.get(k) ?? undefined;
  return reply(app.fetch(req, { ...env, PUBLIC_URL: urlOf(h), CLIENT_IP: ipFrom(h, incoming.socket.remoteAddress) }, ctx));
} }, () => console.log(`同行账已启动：http://${HOST}:${PORT}${PUBLIC_URL && `，对外网址 ${PUBLIC_URL}`}`));

const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
server.on('upgrade', async (req, sock, head) => {
  sock.on('error', () => {});
  let user: { id: number; sid: string; exp: number } | null = null;
  try {
    const o = req.headers.origin, ck = req.headers.cookie || '', sid = (/(?:^|;\s*)__Host-sid=([\w-]+)/.exec(ck) || /(?:^|;\s*)sid=([\w-]+)/.exec(ck))?.[1];
    if (req.url === '/api/ws' && sid && (!o || o === 'http://' + req.headers.host || o === urlOf(k => req.headers[k] as string | undefined))) user = await db.get('SELECT user_id id,token_hash sid,expires_at exp FROM sessions WHERE token_hash=? AND expires_at>?', sha(sid), Date.now());
  } catch (e) { console.error(e); }
  if (!user) return sock.end('HTTP/1.1 401 Unauthorized\r\n\r\n');
  wss.handleUpgrade(req, sock, head, ws => hub.add(ws as Sock, user.id, user.sid, Number(user.exp)));
});
// 每天备份一次：有设定 BACKUP_DIR 才做（见 backup.ts）
function backup() {
  const p = spawn(process.execPath, [...process.execArgv, path.join(ROOT, 'server/backup.ts')], { stdio: 'inherit' });
  p.on('error', e => console.error('备份失败', e)); p.on('exit', code => { if (code) console.error(`备份没有成功（代码 ${code}）`); });
}
let checkedDay = '';
setInterval(() => {
  const t = Date.now(), today = dayOf(t);
  if (today !== checkedDay) { checkedDay = today; if (process.env.BACKUP_DIR) backup(); hub.serial(() => expire({ var: { db, hub }, env, executionCtx: ctx }, t)).catch(e => { checkedDay = ''; console.error(e); }); } // 图片到期，每天检查一次
  for (const [k, h] of hub.uses) if (h.every(x => x[0] <= t)) hub.uses.delete(k);
  db.run('DELETE FROM sessions WHERE expires_at<?', t).catch(e => console.error(e));
  // 已移除的照片保留 15 天（比备份多一天）才真的删除
  db.all<{ file: string }>('SELECT file FROM trash WHERE at<? LIMIT 500', t - 15 * 864e5).then(async l => { for (const { file } of l) { await FILES.delete(file); await db.run('DELETE FROM trash WHERE file=?', file); } }).catch(e => console.error(e));
}, 6e5).unref();
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { db.close().finally(() => process.exit(0)); });
