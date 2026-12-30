// 即时位置：本人按了分享才有，时间到就停；选「正在使用的时候」（mode=1）的，画面关掉或切走就停，回来接着分享，直到本人按停止。只留最后一个点，不留路线，也不进时间线
import { Hono } from 'hono';
import { LEASE, MINUTES, USING } from '../../shared/place.ts';
import { limit, need, now } from '../util.ts';
import { access, activeIds, changed, num } from '../common.ts';
import type { Place, Sharing } from '../../shared/types.ts';
import type { AnyCtx, AppEnv, Arg, Body, Ctx, Db, User } from '../types.ts';

export const places = new Hono<AppEnv>();
// 还在分享的：时间没到、而且那台装置还登录着。p 是 places 的别名，要代入两次现在的时间
export const LIVE = 'p.ends_at>? AND EXISTS(SELECT 1 FROM sessions s WHERE s.token_hash=p.sid AND s.expires_at>?)';
const MINE = '(p.mode=1 OR p.ends_at>?) AND EXISTS(SELECT 1 FROM sessions s WHERE s.token_hash=p.sid AND s.expires_at>?)'; // 自己的：「正在使用的时候」就算暂停着也算还在分享
interface Row { user_id: number; group_id: number; sid: string; lat: number; lng: number; acc: number; at: number; ends_at: number; mode: number }
// 只送「多久以前、还剩多久」，对方装置的时钟不准也不会算错
const view = (r: Omit<Row, 'group_id' | 'sid'>, t: number): Place => ({ id: r.user_id, lat: r.lat, lng: r.lng, acc: r.acc, age: Math.max(0, t - r.at), left: r.ends_at - t, ...(r.mode && { using: true }) });
const tell = async (c: AnyCtx, gid: number, uid: number, place: Place | null, more?: { paused: boolean }) => c.var.hub.emit(await activeIds(c.var.db, gid), { t: 'place', id: gid, uid, place, ...more });
export async function sharing(db: Db, user: Pick<User, 'id' | 'sid'>, t = now()): Promise<Sharing[]> {
  const rows = await db.all<Pick<Row, 'group_id' | 'ends_at' | 'sid' | 'mode'>>(`SELECT p.group_id,p.ends_at,p.sid,p.mode FROM places p JOIN members m ON m.group_id=p.group_id AND m.user_id=p.user_id AND m.status='active' WHERE p.user_id=? AND ${MINE} ORDER BY p.group_id`, user.id, t, t);
  return rows.map(r => ({ id: r.group_id, left: Math.max(0, r.ends_at - t), here: r.sid === user.sid, ...(r.mode && { using: true }) })); // here：是不是这台装置在分享
}
const ok = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max;
export function latlng({ lat, lng }: { lat?: unknown; lng?: unknown }): [number, number] { need(ok(lat, 90) && ok(lng, 180), 400, '位置资料不正确'); return [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5]; } // 小数五位约一公尺
function point(b: Body): [number, number, number] { need(ok(b.acc, 1e8) && b.acc >= 0, 400, '位置资料不正确'); return [...latlng(b), Math.round(b.acc)]; }
// 停止分享：删掉资料，并让团里的人马上看不到。and 是额外的条件
export async function stopPlaces(c: AnyCtx, uid: number, and = '', ...args: Arg[]) {
  const { db } = c.var, gids = (await db.all<{ group_id: number }>(`SELECT group_id FROM places WHERE user_id=?${and}`, uid, ...args)).map(r => r.group_id);
  if (gids.length) await db.run(`DELETE FROM places WHERE user_id=?${and}`, uid, ...args);
  for (const g of gids) { await tell(c, g, uid, null); await changed(c, g); }
}
// 锁团：整个团的都停
export async function clearPlaces(c: AnyCtx, gid: number) { for (const r of await c.var.db.all<{ user_id: number }>('SELECT user_id FROM places WHERE group_id=?', gid)) await stopPlaces(c, r.user_id, ' AND group_id=?', gid); }

places.get('/groups/:gid/places', async c => {
  const { db, user } = c.var, gid = num(c, 'gid'), t = now(); await access(c, gid);
  const rows = await db.all<Row>(`SELECT p.* FROM places p JOIN members m ON m.group_id=p.group_id AND m.user_id=p.user_id AND m.status='active' WHERE p.group_id=? AND ${LIVE} ORDER BY p.user_id`, gid, t, t);
  return c.json({ list: rows.map(r => view(r, t)), sharing: await sharing(db, user, t) });
});
places.put('/groups/:gid/place', async c => {
  const { db, user, body } = c.var, gid = num(c, 'gid'), t = now(); await access(c, gid);
  const mode = body.minutes === USING ? 1 : 0; need(mode || MINUTES.includes(body.minutes as number), 400, '请选择要分享多久'); const [lat, lng, acc] = point(body), ends = t + (mode ? LEASE : (body.minutes as number) * 6e4);
  await limit(c, 'share:' + user.id, 60, 36e5);
  await db.batch([
    db.q('DELETE FROM places WHERE (mode=0 AND ends_at<=?) OR (user_id=? AND group_id=?)', t, user.id, gid),
    db.q('UPDATE places SET sid=? WHERE user_id=?', user.sid, user.id), // 换这台装置来送，其他团也一起换过来
    db.q('INSERT INTO places(user_id,group_id,sid,lat,lng,acc,at,ends_at,mode) VALUES(?,?,?,?,?,?,?,?,?)', user.id, gid, user.sid, lat, lng, acc, t, ends, mode)]);
  await tell(c, gid, user.id, view({ user_id: user.id, lat, lng, acc, at: t, ends_at: ends, mode }, t)); await changed(c, gid);
  return c.json({ sharing: await sharing(db, user, t) });
});
// 装置送来新的位置：更新这台正在分享的每个团。已经停止或到期的不会被加回去
places.post('/places', async c => {
  const { db, user, body, hub } = c.var, t = now(), [lat, lng, acc] = point(body);
  need(hub.burst('place:' + user.id, 200, 6e5), 429, '尝试太多次，请稍后再试');
  const open = body.using === true, on = (await sharing(db, user, t)).filter(s => s.here && (open || !s.using)); // using：画面正开着
  if (on.length) await db.batch([
    db.q('UPDATE places SET lat=?,lng=?,acc=?,at=? WHERE user_id=? AND sid=? AND mode=0 AND ends_at>?', lat, lng, acc, t, user.id, user.sid, t),
    ...(open ? [db.q('UPDATE places SET lat=?,lng=?,acc=?,at=?,ends_at=? WHERE user_id=? AND sid=? AND mode=1', lat, lng, acc, t, t + LEASE, user.id, user.sid)] : [])]);
  for (const s of on) await tell(c, s.id, user.id, view({ user_id: user.id, lat, lng, acc, at: t, ends_at: s.using ? t + LEASE : t + s.left, mode: s.using ? 1 : 0 }, t));
  return c.json({ sharing: await sharing(db, user, t) });
});
const held = (c: Ctx, t: number) => c.var.db.all<Row>('SELECT * FROM places WHERE user_id=? AND sid=? AND mode=1 AND ends_at>?', c.var.user.id, c.var.user.sid, t);
// 没走动，但画面还开着：续租期，位置不变。已经暂停的不会因此恢复，要送新的位置
places.post('/places/alive', async c => {
  const { db, user, hub } = c.var, t = now(), rows = await held(c, t); need(hub.burst('place:' + user.id, 200, 6e5), 429, '尝试太多次，请稍后再试');
  if (rows.length) await db.run('UPDATE places SET ends_at=? WHERE user_id=? AND sid=? AND mode=1 AND ends_at>?', t + LEASE, user.id, user.sid, t);
  for (const r of rows) await tell(c, r.group_id, user.id, view({ ...r, ends_at: t + LEASE }, t));
  return c.json({ sharing: await sharing(db, user, t) });
});
// 画面关掉、切走：大家马上看不到，位置也清掉
places.post('/places/pause', async c => {
  const { db, user } = c.var, t = now(), rows = await held(c, t);
  if (rows.length) await db.run('UPDATE places SET lat=0,lng=0,acc=0,ends_at=? WHERE user_id=? AND sid=? AND mode=1', t, user.id, user.sid);
  for (const r of rows) { await tell(c, r.group_id, user.id, null, { paused: true }); await changed(c, r.group_id); }
  return c.json({ sharing: await sharing(db, user, t) });
});
places.delete('/groups/:gid/place', async c => {
  const { db, user } = c.var, gid = num(c, 'gid'); await access(c, gid, true);
  await stopPlaces(c, user.id, ' AND group_id=?', gid); return c.json({ sharing: await sharing(db, user) });
});
places.delete('/places', async c => { await stopPlaces(c, c.var.user.id); return c.json({ sharing: [] }); });
