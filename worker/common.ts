// 各路由共用的查询与权限
import { LOCKED } from '../shared/expense.ts';
import { FIRST, toLang } from '../shared/i18n/index.ts';
import type { Rates } from '../shared/types.ts';
import { need, now, rows } from './util.ts';
import type { AnyCtx, Arg, Ctx, Db, GroupRow, MemberRow } from './types.ts';

// 画面目前的语言；没说就看账号的设定，再没有就用预设的
export const langOf = (c: AnyCtx) => toLang(c.req.header('x-lang')) ?? toLang(c.var.user?.lang) ?? FIRST;

// 只有团员能进来。锁团后整个团只能看，所以在这里统一挡；锁团后还能做的（聊天、检举、自己的通知设定、团主登记还款、解锁）才传 open
export async function access(c: Ctx, gid: number, open = false) {
  const { db, user } = c.var, uid = user.id;
  const [[row], [m]] = rows(await db.batch([
    db.q<GroupRow>('SELECT * FROM trip_groups WHERE id=?', gid),
    db.q<MemberRow>("SELECT * FROM members WHERE group_id=? AND user_id=? AND status='active'", gid, uid)]));
  need(row && m, 404, '找不到这个团，或你不是团员'); need(open || c.req.method === 'GET' || !row.locked_at, 403, LOCKED);
  const g = { ...row, rates: JSON.parse(row.rates) as Rates };
  const owner = g.owner_id === uid;
  return { g, m, owner, canExp: owner || !!m.can_expenses, canMem: owner || !!m.can_members, canSpot: owner || !!m.can_spots };
}
export type Access = Awaited<ReturnType<typeof access>>;
// 讯息被检举而且达到比例了：遮住、不能删，条件跟禁言一样；a 是 messages 的别名
export const flagged = (a: string) => `(EXISTS(SELECT 1 FROM reports f WHERE f.message_id=${a}.id AND f.outcome='muted') OR EXISTS(SELECT 1 FROM room_reports f WHERE f.message_id=${a}.id AND f.outcome='muted'))`;
// 看得到名字的人：自己、同团的人（包括已经离开的团员）、私讯过的人、同一个小群的人（包括后来离开的）
export const knows = async (db: Db, me: number, uid: number) => uid === me || !!await db.get("SELECT 1 FROM members x JOIN members y ON x.group_id=y.group_id WHERE x.user_id=? AND x.status='active' AND y.user_id=?", me, uid)
  || !!await db.get('SELECT 1 FROM room_reads WHERE room=? AND user_id=?', `d:${Math.min(uid, me)}:${Math.max(uid, me)}`, me)
  || !!await db.get('SELECT 1 FROM circle_members x JOIN circle_members y ON y.circle_id=x.circle_id WHERE x.user_id=? AND x.left_at IS NULL AND y.user_id=?', me, uid);
export const activeIds = async (db: Db, gid: number) => (await db.all<{ user_id: number }>("SELECT user_id FROM members WHERE group_id=? AND status='active'", gid)).map(r => r.user_id);
export const userName = async (db: Db, id: number) => (await db.get<{ name: string }>('SELECT name FROM users WHERE id=?', id))?.name;
export const canInvite = async (db: Db, gid: number, uid: number) => !!await db.get(
  "SELECT 1 FROM members m JOIN trip_groups g ON g.id=m.group_id WHERE m.group_id=? AND m.user_id=? AND m.status='active' AND (m.can_members=1 OR g.owner_id=m.user_id)", gid, uid);
export const log = (db: Db, gid: Arg, actor: Arg, action: string, entity: Arg, data: unknown) =>
  db.q('INSERT INTO activity(group_id,actor_id,action,entity_id,data,at) VALUES(?,?,?,?,?,?)', gid, actor, action, entity, JSON.stringify(data), now());
export const changed = async (c: AnyCtx, gid: number) => c.var.hub.emit(await activeIds(c.var.db, gid), { t: 'group', id: gid });
// 只会往前，不会倒退；回传两个要放进同一批次的动作
export const markRead = (db: Db, room: string, uid: number, id: Arg) => [
  db.q('UPDATE room_reads SET last_id=? WHERE room=? AND user_id=? AND last_id<?', id, room, uid, id),
  db.q('INSERT INTO room_reads(room,user_id,last_id) SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM room_reads WHERE room=? AND user_id=?)', room, uid, id, room, uid)];
export const bytes = (c: Ctx) => c.var.body as unknown as Buffer; // 收原始档案的路由（见 app.ts 的 RAW），body 是整个档案
export const num = (c: AnyCtx, k: string) => { const n = Number(c.req.param(k)); need(Number.isSafeInteger(n), 404, '找不到'); return n; };
export async function sendFile(c: Ctx, key: string, type: string) {
  const f = await c.env.FILES.get(key);
  need(f, 404, '找不到档案');
  return new Response(f.body as BodyInit, { headers: { 'Content-Type': type, 'Content-Length': String(f.size) } });
}
