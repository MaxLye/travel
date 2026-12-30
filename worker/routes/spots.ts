// Places marked on the trip map. Everyone in the trip can see them; only the owner and those allowed to manage the plan and map can add, edit and delete them, whoever added them
import { Hono } from 'hono';
import { isMap } from '../../shared/maps.ts';
import { KINDS, MAX_SPOTS } from '../../shared/place.ts';
import { limit, need, newId, now, str } from '../util.ts';
import { access, changed, log, num } from '../common.ts';
import { latlng } from './places.ts';
import type { Spot } from '../../shared/types.ts';
import type { AppEnv, Body, Ctx } from '../types.ts';

export const spots = new Hono<AppEnv>();
async function admin(c: Ctx, gid: number) { const a = await access(c, gid); need(a.canSpot, 403, 'Only the owner and plan managers can add, edit or delete places.'); return a; }
function read(b: Body) {
  const name = str(b.name, 60, 'Place name'), note = str(b.note, 300, 'Note', false); need(typeof b.kind === 'string' && Object.hasOwn(KINDS, b.kind), 400, 'Please choose a type for the place.');
  const [lat, lng] = latlng(b); return { name, kind: b.kind, note, lat, lng };
}
async function find(c: Ctx) {
  const { db } = c.var, gid = num(c, 'gid'), id = num(c, 'sid'); await admin(c, gid); const s = await db.get<Spot>('SELECT * FROM spots WHERE id=? AND group_id=?', id, gid);
  need(s, 404, 'This place has been deleted.'); return { gid, id, s };
}
spots.post('/groups/:gid/spots', async c => {
  const { db, user, body } = c.var, gid = num(c, 'gid'), t = now(); await admin(c, gid); const v = read(body);
  await limit(c, 'spot:' + user.id, 100, 6e5);
  need(Number((await db.get<{ n: number }>('SELECT count(*) n FROM spots WHERE group_id=?', gid))!.n) < MAX_SPOTS, 400, 'A trip can have up to {n} places.', { n: MAX_SPOTS });
  const [r] = await db.batch([
    db.q('INSERT INTO spots(group_id,user_id,name,kind,note,lat,lng,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)', gid, user.id, v.name, v.kind, v.note, v.lat, v.lng, t, t),
    log(db, gid, user.id, 'spot.create', newId('spots'), { name: v.name })]);
  await changed(c, gid); return c.json({ id: r.meta.last_row_id });
});
spots.put('/groups/:gid/spots/:sid', async c => {
  const { db, user, body } = c.var, { gid, id, s } = await find(c), v = read(body), moved = v.lat !== s.lat || v.lng !== s.lng, pick = ({ name, kind, note }: Pick<Spot, 'name' | 'kind' | 'note'>) => ({ name, kind, note }), before = pick(s), after = pick(v);
  // The history only says that it moved, not the coordinates: entries cannot be deleted, and someone may have marked their home by accident
  if (moved || JSON.stringify(before) !== JSON.stringify(after)) await db.batch([
    db.q('UPDATE spots SET name=?,kind=?,note=?,lat=?,lng=?,updated_at=? WHERE id=?', v.name, v.kind, v.note, v.lat, v.lng, now(), id),
    log(db, gid, user.id, 'spot.update', id, { before, after, moved })]);
  await changed(c, gid); return c.json({ ok: true });
});
spots.delete('/groups/:gid/spots/:sid', async c => {
  const { db, user } = c.var, { gid, id, s } = await find(c);
  await db.batch([db.q('UPDATE plans SET spot_id=NULL WHERE spot_id=?', id), db.q('DELETE FROM spots WHERE id=?', id), log(db, gid, user.id, 'spot.delete', id, { name: s.name })]);
  await changed(c, gid); return c.json({ ok: true });
});
// The trip owner picks the default map for the trip
spots.put('/groups/:gid/map', async c => {
  const { db, user, body } = c.var, gid = num(c, 'gid'), { g, owner } = await access(c, gid);
  need(owner, 403, 'Only the owner can choose the default map.'); need(isMap(body.map), 400, 'That map isn’t available.');
  if (body.map !== g.map) { await db.batch([db.q('UPDATE trip_groups SET map=? WHERE id=?', body.map, gid), log(db, gid, user.id, 'group.map', gid, { before: g.map, after: body.map })]); await changed(c, gid); }
  return c.json({ ok: true });
});
