import { DurableObject } from 'cloudflare:workers';
import { app } from './app.ts';
import { backup } from './backup.ts';
import { useEnv } from './config.ts';
import { expire } from './expire.ts';
import { liveSids, makeBurst, makeDb } from './util.ts';
import type { HubEvent } from '../shared/types.ts';
import type { Env, LocalHub } from './types.ts';

// 全站只有一个 Hub：所有写入在这里排队执行，也负责所有即时连线与次数限制
const MAX_SOCKS = 20;
interface Sock { uid: number; sid: string; exp: number; at: number; view: string | null } // 每条连线记着的资料
const seat = (w: WebSocket) => w.deserializeAttachment() as Sock;
export class Hub extends DurableObject<Env> implements LocalHub {
  tail: Promise<unknown> = Promise.resolve(); checked = 0; #burst = makeBurst(); sql: SqlStorage;
  burst(key: string, max: number, ms: number) { return this.#burst(key, max, ms); }
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env); useEnv(env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS uses(key TEXT NOT NULL, until INTEGER NOT NULL, n INTEGER NOT NULL)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS uses_key ON uses(key,until)');
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  async fetch(req: Request) {
    const h = req.headers; if (new URL(req.url).hostname === 'hub') return this.attach(+h.get('x-uid')!, h.get('x-sid')!, +h.get('x-exp')!); // 只有 app.ts 确认过登录才会用这个网址
    return app.fetch(req, { ...this.env, LOCAL_HUB: this }, this.ctx as unknown as ExecutionContext);
  }
  // 写入动作一个接一个执行，「先检查再写入」之间不会被别人插队
  serial<T>(fn: () => Promise<T>): Promise<T> { const r = this.tail.then(fn); this.tail = r.catch(() => {}); return r; }

  // ---------- 即时连线 ----------
  attach(uid: number, sid: string, exp: number) {
    const [client, ws] = Object.values(new WebSocketPair()), mine = this.ctx.getWebSockets('u:' + uid);
    if (mine.length >= MAX_SOCKS) mine.sort((a, b) => seat(a).at - seat(b).at)[0].close(4001);
    this.ctx.acceptWebSocket(ws, ['u:' + uid]);
    ws.serializeAttachment({ uid, sid, exp, at: Date.now(), view: null } satisfies Sock);
    return new Response(null, { status: 101, webSocket: client });
  }
  // 每五分钟核对一次，登录已经失效的连线就断开
  async prune() {
    const t = Date.now(); if (t - this.checked < 3e5) return; this.checked = t;
    const all = this.ctx.getWebSockets().map(w => [w, seat(w)] as const), live = await liveSids(makeDb(this.env.DB), all.map(([, a]) => a.sid));
    for (const [w, a] of all) if (!live.has(a.sid)) w.close(4001);
  }
  webSocketMessage(ws: WebSocket, d: string | ArrayBuffer) {
    if (typeof d !== 'string' || d.length > 1024) return;
    try { const v = JSON.parse(d); if (v.t === 'view') ws.serializeAttachment({ ...seat(ws), view: typeof v.room === 'string' ? v.room.slice(0, 60) : null }); } catch { /* 忽略 */ }
  }
  webSocketClose(ws: WebSocket, code: number) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* 已关闭 */ } }
  webSocketError() { /* 连线会自动移除 */ }
  async emit(uids: number[], ev: HubEvent) {
    await this.prune(); const s = JSON.stringify(ev), t = Date.now();
    for (const u of new Set(uids)) for (const w of this.ctx.getWebSockets('u:' + u)) try { if (seat(w).exp > t) w.send(s); else w.close(4001); } catch { /* 对方刚断线 */ }
  }
  viewers(room: string) { return this.ctx.getWebSockets().map(seat).filter(a => a?.view === room).map(a => a.uid); }
  drop(uid: number, test: (a: Sock) => boolean) { for (const w of this.ctx.getWebSockets('u:' + uid)) if (test(seat(w))) w.close(4001); }
  dropSession(uid: number, sid: string) { this.drop(uid, a => a.sid === sid); }
  dropOthers(uid: number, sid: string | null) { this.drop(uid, a => a.sid !== sid); }

  // ---------- 次数限制 ----------
  limit(key: string, max: number, ms: number, n = 1) {
    const t = Date.now();
    this.sql.exec('DELETE FROM uses WHERE key=? AND until<=?', key, t);
    if ((this.sql.exec<{ n: number | null }>('SELECT sum(n) n FROM uses WHERE key=?', key).one().n || 0) + n > max) return false;
    this.sql.exec('INSERT INTO uses VALUES(?,?,?)', key, t + ms, n);
    return true;
  }
  clearLimit(key: string) { this.sql.exec('DELETE FROM uses WHERE key=?', key); }

  backup() { this.sql.exec('DELETE FROM uses WHERE until<=?', Date.now()); return this.serial(() => backup(this.env)); }
  expire() { return this.serial(() => expire({ var: { db: makeDb(this.env.DB), hub: this }, env: this.env, executionCtx: { waitUntil: (p: Promise<unknown>) => this.ctx.waitUntil(p) } })); }
}
