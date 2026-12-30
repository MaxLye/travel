// 团标在地图上的地点。全团看得到；只有团主和有「管理行程与地图」权限的人能加、改、删，不分是谁加的
import { Hono } from 'hono';
import { isMap } from '../../shared/maps.ts';
import { KINDS, MAX_SPOTS } from '../../shared/place.ts';
import { limit, need, newId, now, str } from '../util.ts';
import { access, changed, log, num } from '../common.ts';
import { latlng } from './places.ts';
import type { Spot } from '../../shared/types.ts';
import type { AppEnv, Body, Ctx } from '../types.ts';

export const spots = new Hono<AppEnv>();
async function admin(c: Ctx, gid: number) { const a = await access(c, gid); need(a.canSpot, 403, '只有团主和管理行程与地图的人可以加、修改或删除地点'); return a; }
function read(b: Body) {
  const name = str(b.name, 60, '地点名称'), note = str(b.note, 300, '备注', false); need(typeof b.kind === 'string' && Object.hasOwn(KINDS, b.kind), 400, '请选择地点的类型');
  const [lat, lng] = latlng(b); return { name, kind: b.kind, note, lat, lng };
}
async function find(c: Ctx) {
  const { db } = c.var, gid = num(c, 'gid'), id = num(c, 'sid'); await admin(c, gid); const s = await db.get<Spot>('SELECT * FROM spots WHERE id=? AND group_id=?', id, gid);
  need(s, 404, '这个地点已经被删除了'); return { gid, id, s };
}
spots.post('/groups/:gid/spots', async c => {
  const { db, user, body } = c.var, gid = num(c, 'gid'), t = now(); await admin(c, gid); const v = read(body);
  await limit(c, 'spot:' + user.id, 100, 6e5);
  need(Number((await db.get<{ n: number }>('SELECT count(*) n FROM spots WHERE group_id=?', gid))!.n) < MAX_SPOTS, 400, '每个团最多 {n} 个地点', { n: MAX_SPOTS });
  const [r] = await db.batch([
    db.q('INSERT INTO spots(group_id,user_id,name,kind,note,lat,lng,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)', gid, user.id, v.name, v.kind, v.note, v.lat, v.lng, t, t),
    log(db, gid, user.id, 'spot.create', newId('spots'), { name: v.name })]);
  await changed(c, gid); return c.json({ id: r.meta.last_row_id });
});
spots.put('/groups/:gid/spots/:sid', async c => {
  const { db, user, body } = c.var, { gid, id, s } = await find(c), v = read(body), moved = v.lat !== s.lat || v.lng !== s.lng, pick = ({ name, kind, note }: Pick<Spot, 'name' | 'kind' | 'note'>) => ({ name, kind, note }), before = pick(s), after = pick(v);
  // 时间线只记有没有移动，不记坐标：记录不能删，免得有人不小心标了住家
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
// 团主替这个团选预设的地图
spots.put('/groups/:gid/map', async c => {
  const { db, user, body } = c.var, gid = num(c, 'gid'), { g, owner } = await access(c, gid);
  need(owner, 403, '只有团主可以选团预设的地图'); need(isMap(body.map), 400, '没有这个地图可以选');
  if (body.map !== g.map) { await db.batch([db.q('UPDATE trip_groups SET map=? WHERE id=?', body.map, gid), log(db, gid, user.id, 'group.map', gid, { before: g.map, after: body.map })]); await changed(c, gid); }
  return c.json({ ok: true });
});
