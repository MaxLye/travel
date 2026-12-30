// Groups: chats people start with a few others. Only those in it can see it, not even the trip owner. For everyone else it does not exist (every answer is "not found"), and it is not in the trip history
import { Hono } from 'hono';
import { limit, need, newId, now, str } from '../util.ts';
import { markRead, num } from '../common.ts';
import { circleEnd, circleOf, circleTitle, heir, judge } from '../circles.ts';
import { push } from '../push.ts';
import { postNote } from './chat.ts';
import type { ChatPush, Person } from '../../shared/types.ts';
import type { AppEnv, Arg, Ctx, Db } from '../types.ts';

export const circles = new Hono<AppEnv>();
const MODES: ChatPush[] = ['mention', 'all', 'off'], MAX = 200; // circle_members.notify stores the position, the same as members.notify_chat
// Who can be added: full members of a trip we share now, and people who have written to me. Strangers cannot be found, so nobody can be added just to bother them
// While muted in a trip, a group cannot be used to reach the people in it; people are also left out if one of us reported the other in direct messages
const reach = (db: Db, me: number) => db.all<Person>(`SELECT u.id,u.name,u.avatar FROM users u WHERE u.id<>? AND u.is_ward=0 AND u.deleted_at IS NULL AND (
  u.id IN (SELECT y.user_id FROM members x JOIN members y ON y.group_id=x.group_id AND y.status='active' WHERE x.user_id=? AND x.status='active' AND x.muted_at IS NULL)
  OR u.id IN (SELECT m.sender_id FROM room_reads d JOIN messages m ON m.room=d.room WHERE d.user_id=? AND d.room LIKE 'd:%'))
  AND NOT EXISTS(SELECT 1 FROM room_reports r WHERE r.closed_at IS NULL AND r.room LIKE 'd:%' AND ((r.reporter_id=? AND r.target_id=u.id) OR (r.target_id=? AND r.reporter_id=u.id))) ORDER BY u.name,u.id`, me, me, me, me, me);
async function pick(c: Ctx, v: unknown, not: number[]) {
  need(Array.isArray(v) && v.length <= MAX && v.every(Number.isSafeInteger), 400, 'Please choose the people again.');
  const ids = new Set((v as number[]).filter(u => !not.includes(u))), ok = ids.size ? (await reach(c.var.db, c.var.user.id)).filter(u => ids.has(u.id)) : [];
  need(ok.length === ids.size, 400, 'Please choose the people again.'); need(not.length + ok.length <= MAX, 400, 'A group can have up to {n} people.', { n: MAX }); return ok;
}
const last = async (db: Db) => (await db.get<{ n: number | null }>('SELECT max(id) n FROM messages'))!.n || 0, who = (list: { id: number; name: string }[]) => ({ ids: list.map(u => u.id), names: list.map(u => u.name) });
interface Old { notify?: number; muted_at?: number | null; mutes?: number } // The previous settings of someone who left and came back
const join = (db: Db, id: Arg, u: number, by: number, since: number, at: number, old: Old = {}) => db.q('INSERT INTO circle_members(circle_id,user_id,added_by,since,joined_at,notify,muted_at,mutes) VALUES(?,?,?,?,?,?,?,?)', id, u, by, since, at, old.notify ?? 1, old.muted_at ?? null, old.mutes ?? 0);
const welcome = (c: Ctx, g: { id: number; name: string; list: { id: number; name: string }[] }, list: Person[]) => push(c, list.map(u => u.id), (t, nick, uid) => ({ title: circleTitle(g, t, nick, uid), body: t('{name} added you to a group', { name: nick(c.var.user.id, c.var.user.name) }), url: `/s/${g.id}`, tag: 's:' + g.id }), g.list.map(u => u.id));
const MAN = 'Only the group owner and admins can do this.', OWN = 'Only the group owner can do this.';

circles.get('/me/people', async c => c.json(await reach(c.var.db, c.var.user.id)));
circles.post('/circles', async c => {
  const { db, user, body } = c.var, name = str(body.name, 40, 'Group name', false), at = now(), list = await pick(c, body.users, [user.id]);
  need(list.length > 1, 400, 'Choose at least two people. For just one, send a direct message.'); await limit(c, 'circle:' + user.id, 30, 864e5);
  const since = await last(db), id = newId('circles'), all = [{ id: user.id, name: user.name }, ...list];
  const [r] = await db.batch([db.q('INSERT INTO circles(owner_id,name,created_at) VALUES(?,?,?)', user.id, name, at), ...all.map(u => join(db, id, u.id, user.id, since, at))]);
  const cid = r.meta.last_row_id; await postNote(c, cid, all.map(u => u.id), { a: 'new', ...who(list) }); welcome(c, { id: cid, name, list: all }, list);
  return c.json({ id: cid });
});
// Rename the group (owner and admins), change the report ratio (owner only)
circles.put('/circles/:cid', async c => {
  const { db, body } = c.var, a = await circleOf(c, num(c, 'cid')), v = body.ratio as number | undefined, name = body.name === undefined ? a.name : str(body.name, 40, 'Group name', false); need(a.man, 403, MAN);
  if (v !== undefined && v !== a.ratio) {
    need(a.owner === a.me.id, 403, 'Only the group owner can set the report threshold.'); need(Number.isInteger(v) && v >= 1 && v <= 100, 400, 'The share must be between 1% and 100%.');
    await db.run('UPDATE circles SET report_ratio=? WHERE id=?', v, a.id); await postNote(c, a.id, a.users, { a: 'ratio', n: v }); await judge(c, a.id);
  }
  if (name !== a.name) { await db.run('UPDATE circles SET name=? WHERE id=?', name, a.id); await postNote(c, a.id, a.users, { a: 'name', name }); }
  return c.json({ ok: true });
});
circles.post('/circles/:cid/members', async c => {
  const { db, body, user } = c.var, a = await circleOf(c, num(c, 'cid')), at = now(); need(a.man, 403, MAN); const list = await pick(c, body.users, a.users);
  need(list.length, 400, 'Choose at least one person.'); await limit(c, 'circle-add:' + user.id, 60, 36e5);
  // New people (including those who left and came back) start from now and cannot see earlier messages; anyone muted before leaving is still muted
  const since = await last(db), old = new Map((await db.all<Required<Old> & { user_id: number }>('SELECT user_id,notify,muted_at,mutes FROM circle_members WHERE circle_id=?', a.id)).map(x => [x.user_id, x]));
  await db.batch(list.flatMap(u => [db.q('DELETE FROM circle_members WHERE circle_id=? AND user_id=?', a.id, u.id), join(db, a.id, u.id, user.id, since, at, old.get(u.id)), ...markRead(db, 's:' + a.id, u.id, since)]));
  await postNote(c, a.id, [...a.users, ...list.map(u => u.id)], { a: 'add', ...who(list) }); welcome(c, { ...a, list: [...a.list, ...list] }, list);
  return c.json({ ok: true });
});
async function find(c: Ctx) { const a = await circleOf(c, num(c, 'cid')), uid = num(c, 'uid'), t = a.list.find(x => x.id === uid); return { a, uid, t, self: uid === a.me.id }; }
const GONE = 'This person is no longer in the group.';
circles.put('/circles/:cid/members/:uid', async c => {
  const { db, body } = c.var, { a, uid, t, self } = await find(c), on = body.admin; need(a.owner === a.me.id, 403, OWN); need(t, 404, GONE); need(!self && typeof on === 'boolean', 400, 'The data isn’t in the right format.');
  if (!!t.admin !== on) { await db.run('UPDATE circle_members SET admin=? WHERE circle_id=? AND user_id=?', +on, a.id, uid); await postNote(c, a.id, a.users, { a: on ? 'admin' : 'unadmin', ...who([t]) }); }
  return c.json({ ok: true });
});
// Leave, or remove someone. Admins cannot remove the owner or other admins
circles.delete('/circles/:cid/members/:uid', async c => {
  const { db, hub } = c.var, { a, uid, t, self } = await find(c), owner = a.owner === a.me.id;
  need(self || a.man, 403, MAN); need(t, 404, GONE); need(self || owner || (uid !== a.owner && !t.admin), 403, 'Admins can’t remove the owner or other admins.');
  const rest = a.list.filter(x => x.id !== uid);
  await db.batch([db.q('UPDATE circle_members SET left_at=?,admin=0 WHERE circle_id=? AND user_id=?', now(), a.id, uid), ...(!rest.length ? circleEnd(db, a.id, now()) : uid === a.owner ? [db.q('UPDATE circles SET owner_id=? WHERE id=?', heir(rest), a.id)] : [])]);
  if (rest.length) { await postNote(c, a.id, rest.map(x => x.id), self ? { a: 'leave' } : { a: 'remove', ...who([t]) }); await judge(c, a.id); } // With fewer people, the threshold changes too
  await hub.emit([uid], { t: 'circle', id: a.id });
  return c.json({ ok: true });
});
circles.post('/circles/:cid/members/:uid/unmute', async c => {
  const { db } = c.var, { a, uid, t, self } = await find(c); need(a.man, 403, 'Only the group owner or an admin can lift a mute.'); need(t, 404, GONE); need(!self, 403, 'You can’t lift your own mute. Ask the owner or another admin.'); need(t.muted_at, 400, 'This person isn’t muted.');
  await db.batch([db.q('UPDATE circle_members SET muted_at=NULL WHERE circle_id=? AND user_id=?', a.id, uid), db.q("UPDATE room_reports SET closed_at=?,outcome='lapsed' WHERE room=? AND target_id=? AND closed_at IS NULL", now(), 's:' + a.id, uid)]);
  await postNote(c, a.id, a.users, { a: 'unmute', ...who([t]) });
  push(c, [uid], (s, nick, to) => ({ title: circleTitle(a, s, nick, to), body: s('You’re no longer muted and can post again'), url: '/s/' + a.id, tag: 'mute:s:' + a.id }), a.users);
  return c.json({ ok: true });
});
circles.put('/circles/:cid/notify', async c => {
  const { db, user, body } = c.var, a = await circleOf(c, num(c, 'cid')), n = MODES.indexOf(body.chat as ChatPush); need(n >= 0, 400, 'The data isn’t in the right format.');
  await db.run('UPDATE circle_members SET notify=? WHERE circle_id=? AND user_id=?', n, a.id, user.id);
  return c.json({ ok: true });
});
