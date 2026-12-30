// 行程规划：这趟旅程的目的与方向，加上每天要做的事。全团看得到；团主和有「管理行程与地图」权限的人能改，不分是谁加的
import { Hono } from 'hono';
import { MAX_ABOUT, MAX_NOTE, MAX_PLANS, MAX_TITLE } from '../../shared/plan.ts';
import { date, limit, need, newId, now, str } from '../util.ts';
import { access, changed, log, num } from '../common.ts';
import type { PlanItem } from '../../shared/types.ts';
import type { AppEnv, Body, Ctx } from '../types.ts';

export const plans = new Hono<AppEnv>();
async function editor(c: Ctx) { const gid = num(c, 'gid'), a = await access(c, gid); need(a.canSpot, 403, '只有团主和管理行程与地图的人可以改行程'); return { gid, g: a.g }; }
type Core = Pick<PlanItem, 'day' | 'time' | 'title' | 'note' | 'spot_id'>;
const spotName = async (c: Ctx, gid: number, id: number | null) => id === null ? null : (await c.var.db.get<{ name: string }>('SELECT name FROM spots WHERE id=? AND group_id=?', id, gid))?.name;
async function read(c: Ctx, gid: number, b: Body): Promise<Core & { spot: string | null }> {
  const title = str(b.title, MAX_TITLE, '要做什么'), note = str(b.note, MAX_NOTE, '备注', false), day = date(b.day, '日期', false), time = b.time || null, id = b.spot_id ?? null;
  need(time === null || typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time), 400, '{@name}格式不正确', { name: '时间' });
  need(id === null || Number.isSafeInteger(id), 400, '找不到这个地点'); const spot = await spotName(c, gid, id as number | null); need(spot !== undefined, 400, '找不到这个地点');
  return { title, note, day, time, spot_id: id as number | null, spot };
}
async function find(c: Ctx) {
  const { gid } = await editor(c), id = num(c, 'pid'), p = await c.var.db.get<Core>('SELECT day,time,title,note,spot_id FROM plans WHERE id=? AND group_id=?', id, gid); need(p, 404, '这一项已经被删除了'); return { gid, id, p };
}
// 时间线记地点的名称，地点之后删掉了也看得懂
const facts = ({ title, day, time, note, spot }: Core & { spot: string | null }) => ({ title, day, time, note, spot });

plans.put('/groups/:gid/about', async c => {
  const { db, user, body } = c.var, { gid, g } = await editor(c), about = str(body.about, MAX_ABOUT, '旅程介绍', false);
  if (about !== g.about) await db.batch([db.q('UPDATE trip_groups SET about=? WHERE id=?', about, gid), log(db, gid, user.id, 'group.about', gid, { before: g.about, after: about })]);
  await changed(c, gid); return c.json({ ok: true });
});
plans.post('/groups/:gid/plans', async c => {
  const { db, user, body } = c.var, { gid } = await editor(c), v = await read(c, gid, body), t = now(); await limit(c, 'plan:' + user.id, 200, 6e5);
  need(Number((await db.get<{ n: number }>('SELECT count(*) n FROM plans WHERE group_id=?', gid))!.n) < MAX_PLANS, 400, '每个团最多 {n} 项行程', { n: MAX_PLANS });
  const [r] = await db.batch([
    db.q('INSERT INTO plans(group_id,user_id,day,time,title,note,spot_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)', gid, user.id, v.day, v.time, v.title, v.note, v.spot_id, t, t),
    log(db, gid, user.id, 'plan.create', newId('plans'), { after: facts(v) })]);
  await changed(c, gid); return c.json({ id: r.meta.last_row_id });
});
plans.put('/groups/:gid/plans/:pid', async c => {
  const { db, user, body } = c.var, { gid, id, p } = await find(c), v = await read(c, gid, body), before = facts({ ...p, spot: await spotName(c, gid, p.spot_id) ?? null }), after = facts(v);
  if (JSON.stringify(before) !== JSON.stringify(after) || p.spot_id !== v.spot_id) await db.batch([
    db.q('UPDATE plans SET day=?,time=?,title=?,note=?,spot_id=?,updated_at=? WHERE id=?', v.day, v.time, v.title, v.note, v.spot_id, now(), id),
    log(db, gid, user.id, 'plan.update', id, { before, after })]);
  await changed(c, gid); return c.json({ ok: true });
});
plans.delete('/groups/:gid/plans/:pid', async c => {
  const { db, user } = c.var, { gid, id, p } = await find(c);
  await db.batch([db.q('DELETE FROM plans WHERE id=?', id), log(db, gid, user.id, 'plan.delete', id, { before: facts({ ...p, spot: await spotName(c, gid, p.spot_id) ?? null }) })]);
  await changed(c, gid); return c.json({ ok: true });
});
