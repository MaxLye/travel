// 小群聊：自己挑几个人开的群。只有群里的人看得到，团主也一样；对别人来说这个群不存在（回应都是找不到），也不写进团的时间线
import { Hono } from 'hono';
import { limit, need, newId, now, str } from '../util.ts';
import { markRead, num } from '../common.ts';
import { circleEnd, circleOf, circleTitle, heir, judge } from '../circles.ts';
import { push } from '../push.ts';
import { postNote } from './chat.ts';
import type { ChatPush, Person } from '../../shared/types.ts';
import type { AppEnv, Arg, Ctx, Db } from '../types.ts';

export const circles = new Hono<AppEnv>();
const MODES: ChatPush[] = ['mention', 'all', 'off'], MAX = 200; // circle_members.notify 存的是位置，跟 members.notify_chat 一样
// 能找来聊的人：现在同一个团的正式团员，以及私讯过自己的人。没同过团的人找不到，防止到处加人骚扰
// 在某个团被禁言时，不能靠开小群把那个团的人拉过来；私讯里有一方检举了另一方的，也不列
const reach = (db: Db, me: number) => db.all<Person>(`SELECT u.id,u.name,u.avatar FROM users u WHERE u.id<>? AND u.is_ward=0 AND u.deleted_at IS NULL AND (
  u.id IN (SELECT y.user_id FROM members x JOIN members y ON y.group_id=x.group_id AND y.status='active' WHERE x.user_id=? AND x.status='active' AND x.muted_at IS NULL)
  OR u.id IN (SELECT m.sender_id FROM room_reads d JOIN messages m ON m.room=d.room WHERE d.user_id=? AND d.room LIKE 'd:%'))
  AND NOT EXISTS(SELECT 1 FROM room_reports r WHERE r.closed_at IS NULL AND r.room LIKE 'd:%' AND ((r.reporter_id=? AND r.target_id=u.id) OR (r.target_id=? AND r.reporter_id=u.id))) ORDER BY u.name,u.id`, me, me, me, me, me);
async function pick(c: Ctx, v: unknown, not: number[]) {
  need(Array.isArray(v) && v.length <= MAX && v.every(Number.isSafeInteger), 400, '请重新选择要加的人');
  const ids = new Set((v as number[]).filter(u => !not.includes(u))), ok = ids.size ? (await reach(c.var.db, c.var.user.id)).filter(u => ids.has(u.id)) : [];
  need(ok.length === ids.size, 400, '请重新选择要加的人'); need(not.length + ok.length <= MAX, 400, '小群最多 {n} 个人', { n: MAX }); return ok;
}
const last = async (db: Db) => (await db.get<{ n: number | null }>('SELECT max(id) n FROM messages'))!.n || 0, who = (list: { id: number; name: string }[]) => ({ ids: list.map(u => u.id), names: list.map(u => u.name) });
interface Old { notify?: number; muted_at?: number | null; mutes?: number } // 离开过又回来的人原本的设定
const join = (db: Db, id: Arg, u: number, by: number, since: number, at: number, old: Old = {}) => db.q('INSERT INTO circle_members(circle_id,user_id,added_by,since,joined_at,notify,muted_at,mutes) VALUES(?,?,?,?,?,?,?,?)', id, u, by, since, at, old.notify ?? 1, old.muted_at ?? null, old.mutes ?? 0);
const welcome = (c: Ctx, g: { id: number; name: string; list: { id: number; name: string }[] }, list: Person[]) => push(c, list.map(u => u.id), (t, nick, uid) => ({ title: circleTitle(g, t, nick, uid), body: t('{name} 把你加进了小群', { name: nick(c.var.user.id, c.var.user.name) }), url: `/s/${g.id}`, tag: 's:' + g.id }), g.list.map(u => u.id));
const MAN = '只有群主和管理员可以这样做', OWN = '只有群主可以这样做';

circles.get('/me/people', async c => c.json(await reach(c.var.db, c.var.user.id)));
circles.post('/circles', async c => {
  const { db, user, body } = c.var, name = str(body.name, 40, '群名', false), at = now(), list = await pick(c, body.users, [user.id]);
  need(list.length > 1, 400, '至少选两个人。只找一个人的话，直接私讯就好'); await limit(c, 'circle:' + user.id, 30, 864e5);
  const since = await last(db), id = newId('circles'), all = [{ id: user.id, name: user.name }, ...list];
  const [r] = await db.batch([db.q('INSERT INTO circles(owner_id,name,created_at) VALUES(?,?,?)', user.id, name, at), ...all.map(u => join(db, id, u.id, user.id, since, at))]);
  const cid = r.meta.last_row_id; await postNote(c, cid, all.map(u => u.id), { a: 'new', ...who(list) }); welcome(c, { id: cid, name, list: all }, list);
  return c.json({ id: cid });
});
// 改群名（群主与管理员）、检举比例（只有群主）
circles.put('/circles/:cid', async c => {
  const { db, body } = c.var, a = await circleOf(c, num(c, 'cid')), v = body.ratio as number | undefined, name = body.name === undefined ? a.name : str(body.name, 40, '群名', false); need(a.man, 403, MAN);
  if (v !== undefined && v !== a.ratio) {
    need(a.owner === a.me.id, 403, '只有群主可以设定检举比例'); need(Number.isInteger(v) && v >= 1 && v <= 100, 400, '检举比例要在 1% 到 100% 之间');
    await db.run('UPDATE circles SET report_ratio=? WHERE id=?', v, a.id); await postNote(c, a.id, a.users, { a: 'ratio', n: v }); await judge(c, a.id);
  }
  if (name !== a.name) { await db.run('UPDATE circles SET name=? WHERE id=?', name, a.id); await postNote(c, a.id, a.users, { a: 'name', name }); }
  return c.json({ ok: true });
});
circles.post('/circles/:cid/members', async c => {
  const { db, body, user } = c.var, a = await circleOf(c, num(c, 'cid')), at = now(); need(a.man, 403, MAN); const list = await pick(c, body.users, a.users);
  need(list.length, 400, '请至少选一个人'); await limit(c, 'circle-add:' + user.id, 60, 36e5);
  // 新加的人（包括离开过又回来的）从现在开始看，之前的讯息看不到；离开前被禁言的，回来还是禁言
  const since = await last(db), old = new Map((await db.all<Required<Old> & { user_id: number }>('SELECT user_id,notify,muted_at,mutes FROM circle_members WHERE circle_id=?', a.id)).map(x => [x.user_id, x]));
  await db.batch(list.flatMap(u => [db.q('DELETE FROM circle_members WHERE circle_id=? AND user_id=?', a.id, u.id), join(db, a.id, u.id, user.id, since, at, old.get(u.id)), ...markRead(db, 's:' + a.id, u.id, since)]));
  await postNote(c, a.id, [...a.users, ...list.map(u => u.id)], { a: 'add', ...who(list) }); welcome(c, { ...a, list: [...a.list, ...list] }, list);
  return c.json({ ok: true });
});
async function find(c: Ctx) { const a = await circleOf(c, num(c, 'cid')), uid = num(c, 'uid'), t = a.list.find(x => x.id === uid); return { a, uid, t, self: uid === a.me.id }; }
const GONE = '他已经不在这个小群了';
circles.put('/circles/:cid/members/:uid', async c => {
  const { db, body } = c.var, { a, uid, t, self } = await find(c), on = body.admin; need(a.owner === a.me.id, 403, OWN); need(t, 404, GONE); need(!self && typeof on === 'boolean', 400, '资料格式不正确');
  if (!!t.admin !== on) { await db.run('UPDATE circle_members SET admin=? WHERE circle_id=? AND user_id=?', +on, a.id, uid); await postNote(c, a.id, a.users, { a: on ? 'admin' : 'unadmin', ...who([t]) }); }
  return c.json({ ok: true });
});
// 自己离开，或把别人移出。管理员不能移出群主和其他管理员
circles.delete('/circles/:cid/members/:uid', async c => {
  const { db, hub } = c.var, { a, uid, t, self } = await find(c), owner = a.owner === a.me.id;
  need(self || a.man, 403, MAN); need(t, 404, GONE); need(self || owner || (uid !== a.owner && !t.admin), 403, '管理员不能移出群主和其他管理员');
  const rest = a.list.filter(x => x.id !== uid);
  await db.batch([db.q('UPDATE circle_members SET left_at=?,admin=0 WHERE circle_id=? AND user_id=?', now(), a.id, uid), ...(!rest.length ? circleEnd(db, a.id, now()) : uid === a.owner ? [db.q('UPDATE circles SET owner_id=? WHERE id=?', heir(rest), a.id)] : [])]);
  if (rest.length) { await postNote(c, a.id, rest.map(x => x.id), self ? { a: 'leave' } : { a: 'remove', ...who([t]) }); await judge(c, a.id); } // 人数变少，门槛也会变
  await hub.emit([uid], { t: 'circle', id: a.id });
  return c.json({ ok: true });
});
circles.post('/circles/:cid/members/:uid/unmute', async c => {
  const { db } = c.var, { a, uid, t, self } = await find(c); need(a.man, 403, '只有群主或管理员可以解除禁言'); need(t, 404, GONE); need(!self, 403, '不能解除自己的禁言，请群主或另一位管理员帮忙'); need(t.muted_at, 400, '他没有被禁言');
  await db.batch([db.q('UPDATE circle_members SET muted_at=NULL WHERE circle_id=? AND user_id=?', a.id, uid), db.q("UPDATE room_reports SET closed_at=?,outcome='lapsed' WHERE room=? AND target_id=? AND closed_at IS NULL", now(), 's:' + a.id, uid)]);
  await postNote(c, a.id, a.users, { a: 'unmute', ...who([t]) });
  push(c, [uid], (s, nick, to) => ({ title: circleTitle(a, s, nick, to), body: s('禁言已解除，你可以继续发言了'), url: '/s/' + a.id, tag: 'mute:s:' + a.id }), a.users);
  return c.json({ ok: true });
});
circles.put('/circles/:cid/notify', async c => {
  const { db, user, body } = c.var, a = await circleOf(c, num(c, 'cid')), n = MODES.indexOf(body.chat as ChatPush); need(n >= 0, 400, '资料格式不正确');
  await db.run('UPDATE circle_members SET notify=? WHERE circle_id=? AND user_id=?', n, a.id, user.id);
  return c.json({ ok: true });
});
