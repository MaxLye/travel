// Live location: only there after someone presses share, and stops when the time is up. With "while using the app" (mode=1) it stops when the page closes or is switched away and continues when they return, until they press stop. Only the last point is kept, never a route, and it is not in the history
import { Hono } from 'hono';
import { LEASE, MINUTES, USING } from '../../shared/place.ts';
import { limit, need, now } from '../util.ts';
import { access, activeIds, changed, num } from '../common.ts';
import type { Place, Sharing } from '../../shared/types.ts';
import type { AnyCtx, AppEnv, Arg, Body, Ctx, Db, User } from '../types.ts';

export const places = new Hono<AppEnv>();
// Still sharing: time is not up and that device is still signed in. p is the alias for places, and the current time goes in twice
export const LIVE = 'p.ends_at>? AND EXISTS(SELECT 1 FROM sessions s WHERE s.token_hash=p.sid AND s.expires_at>?)';
const MINE = '(p.mode=1 OR p.ends_at>?) AND EXISTS(SELECT 1 FROM sessions s WHERE s.token_hash=p.sid AND s.expires_at>?)'; // My own: "while using the app" counts as sharing even when paused
interface Row { user_id: number; group_id: number; sid: string; lat: number; lng: number; acc: number; at: number; ends_at: number; mode: number }
// Only send "how long ago" and "how long left", so a wrong clock on the other device does not matter
const view = (r: Omit<Row, 'group_id' | 'sid'>, t: number): Place => ({ id: r.user_id, lat: r.lat, lng: r.lng, acc: r.acc, age: Math.max(0, t - r.at), left: r.ends_at - t, ...(r.mode && { using: true }) });
const tell = async (c: AnyCtx, gid: number, uid: number, place: Place | null, more?: { paused: boolean }) => c.var.hub.emit(await activeIds(c.var.db, gid), { t: 'place', id: gid, uid, place, ...more });
export async function sharing(db: Db, user: Pick<User, 'id' | 'sid'>, t = now()): Promise<Sharing[]> {
  const rows = await db.all<Pick<Row, 'group_id' | 'ends_at' | 'sid' | 'mode'>>(`SELECT p.group_id,p.ends_at,p.sid,p.mode FROM places p JOIN members m ON m.group_id=p.group_id AND m.user_id=p.user_id AND m.status='active' WHERE p.user_id=? AND ${MINE} ORDER BY p.group_id`, user.id, t, t);
  return rows.map(r => ({ id: r.group_id, left: Math.max(0, r.ends_at - t), here: r.sid === user.sid, ...(r.mode && { using: true }) })); // here: whether this device is the one sharing
}
const ok = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max;
export function latlng({ lat, lng }: { lat?: unknown; lng?: unknown }): [number, number] { need(ok(lat, 90) && ok(lng, 180), 400, 'That location isn’t valid.'); return [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5]; } // Five decimals are about one metre
function point(b: Body): [number, number, number] { need(ok(b.acc, 1e8) && b.acc >= 0, 400, 'That location isn’t valid.'); return [...latlng(b), Math.round(b.acc)]; }
// Stop sharing: delete the data and hide it from the trip right away. and is an extra condition
export async function stopPlaces(c: AnyCtx, uid: number, and = '', ...args: Arg[]) {
  const { db } = c.var, gids = (await db.all<{ group_id: number }>(`SELECT group_id FROM places WHERE user_id=?${and}`, uid, ...args)).map(r => r.group_id);
  if (gids.length) await db.run(`DELETE FROM places WHERE user_id=?${and}`, uid, ...args);
  for (const g of gids) { await tell(c, g, uid, null); await changed(c, g); }
}
// Locking the trip stops it for everyone in it
export async function clearPlaces(c: AnyCtx, gid: number) { for (const r of await c.var.db.all<{ user_id: number }>('SELECT user_id FROM places WHERE group_id=?', gid)) await stopPlaces(c, r.user_id, ' AND group_id=?', gid); }

places.get('/groups/:gid/places', async c => {
  const { db, user } = c.var, gid = num(c, 'gid'), t = now(); await access(c, gid);
  const rows = await db.all<Row>(`SELECT p.* FROM places p JOIN members m ON m.group_id=p.group_id AND m.user_id=p.user_id AND m.status='active' WHERE p.group_id=? AND ${LIVE} ORDER BY p.user_id`, gid, t, t);
  return c.json({ list: rows.map(r => view(r, t)), sharing: await sharing(db, user, t) });
});
places.put('/groups/:gid/place', async c => {
  const { db, user, body } = c.var, gid = num(c, 'gid'), t = now(); await access(c, gid);
  const mode = body.minutes === USING ? 1 : 0; need(mode || MINUTES.includes(body.minutes as number), 400, 'Please choose how long to share.'); const [lat, lng, acc] = point(body), ends = t + (mode ? LEASE : (body.minutes as number) * 6e4);
  await limit(c, 'share:' + user.id, 60, 36e5);
  await db.batch([
    db.q('DELETE FROM places WHERE (mode=0 AND ends_at<=?) OR (user_id=? AND group_id=?)', t, user.id, gid),
    db.q('UPDATE places SET sid=? WHERE user_id=?', user.sid, user.id), // This device sends from now on, for the other trips too
    db.q('INSERT INTO places(user_id,group_id,sid,lat,lng,acc,at,ends_at,mode) VALUES(?,?,?,?,?,?,?,?,?)', user.id, gid, user.sid, lat, lng, acc, t, ends, mode)]);
  await tell(c, gid, user.id, view({ user_id: user.id, lat, lng, acc, at: t, ends_at: ends, mode }, t)); await changed(c, gid);
  return c.json({ sharing: await sharing(db, user, t) });
});
// A device sends a new position: update every trip it is sharing with. Those that stopped or ran out are not added back
places.post('/places', async c => {
  const { db, user, body, hub } = c.var, t = now(), [lat, lng, acc] = point(body);
  need(hub.burst('place:' + user.id, 200, 6e5), 429, 'Too many attempts. Please try again later.');
  const open = body.using === true, on = (await sharing(db, user, t)).filter(s => s.here && (open || !s.using)); // using: the page is open
  if (on.length) await db.batch([
    db.q('UPDATE places SET lat=?,lng=?,acc=?,at=? WHERE user_id=? AND sid=? AND mode=0 AND ends_at>?', lat, lng, acc, t, user.id, user.sid, t),
    ...(open ? [db.q('UPDATE places SET lat=?,lng=?,acc=?,at=?,ends_at=? WHERE user_id=? AND sid=? AND mode=1', lat, lng, acc, t, t + LEASE, user.id, user.sid)] : [])]);
  for (const s of on) await tell(c, s.id, user.id, view({ user_id: user.id, lat, lng, acc, at: t, ends_at: s.using ? t + LEASE : t + s.left, mode: s.using ? 1 : 0 }, t));
  return c.json({ sharing: await sharing(db, user, t) });
});
const held = (c: Ctx, t: number) => c.var.db.all<Row>('SELECT * FROM places WHERE user_id=? AND sid=? AND mode=1 AND ends_at>?', c.var.user.id, c.var.user.sid, t);
// Not moving but the page is still open: extend the lease, same position. This does not resume a paused one, which needs a new position
places.post('/places/alive', async c => {
  const { db, user, hub } = c.var, t = now(), rows = await held(c, t); need(hub.burst('place:' + user.id, 200, 6e5), 429, 'Too many attempts. Please try again later.');
  if (rows.length) await db.run('UPDATE places SET ends_at=? WHERE user_id=? AND sid=? AND mode=1 AND ends_at>?', t + LEASE, user.id, user.sid, t);
  for (const r of rows) await tell(c, r.group_id, user.id, view({ ...r, ends_at: t + LEASE }, t));
  return c.json({ sharing: await sharing(db, user, t) });
});
// The page was closed or switched away: hidden from everyone right away, and the position is cleared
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
