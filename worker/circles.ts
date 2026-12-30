// Queries shared by group chats. A group does not belong to a trip: it stays, and people can keep talking, after they leave the trip
import { needed } from '../shared/report.ts';
import { need, now, rows as lists } from './util.ts';
import { purge } from './expire.ts';
import { push } from './push.ts';
import { postNote } from './routes/chat.ts';
import type { ChatPush, Circle } from '../shared/types.ts';
import type { Nick, T } from './push.ts';
import type { Ctx, Db, Stmt } from './types.ts';

export interface Mate { id: number; name: string; since: number; admin: number; notify: number; muted_at: number | null; mutes: number }
interface Base { id: number; name: string; owner: number; ratio: number }
const NOTIFY: ChatPush[] = ['mention', 'all', 'off'];
// For anyone outside the group it does not exist. man: the owner or an admin
export async function circleOf(c: Ctx, cid: number) {
  const { db, user } = c.var, [[g], list] = lists(await db.batch([
    db.q<Base>('SELECT id,name,owner_id owner,report_ratio ratio FROM circles WHERE id=?', cid),
    db.q<Mate>('SELECT x.user_id id,x.since,x.admin,x.notify,x.muted_at,x.mutes,u.name FROM circle_members x JOIN users u ON u.id=x.user_id WHERE x.circle_id=? AND x.left_at IS NULL ORDER BY x.joined_at,x.user_id', cid)])), me = list.find(x => x.id === user.id);
  need(g && me, 404, 'Conversation not found.');
  return { ...g, list, me, users: list.map(x => x.id), man: g.owner === user.id || !!me.admin };
}
export type CircleAccess = Awaited<ReturnType<typeof circleOf>>;
// Who takes over when the owner leaves: the admin who joined first, or whoever joined first if there are no admins
export const heir = (list: Pick<Mate, 'id' | 'admin'>[]) => (list.find(x => x.admin) || list[0]).id;
// Without a group name, use the other people's names, with the nicknames each viewer chose
export const circleTitle = (g: { name: string; list: Pick<Mate, 'id' | 'name'>[] }, t: T, nick: Nick, uid: number) => g.name || g.list.filter(x => x.id !== uid).slice(0, 4).map(x => nick(x.id, x.name)).join(t(', ')) || t('Group');
// For the home page; unread and called are the two unread counts from account.ts
export async function myCircles(db: Db, uid: number, unread: (room: string) => string, called: (room: string) => string): Promise<Circle[]> {
  const R = "concat('s:',c.id)", rows = await db.all<Omit<Circle, 'notify' | 'called' | 'people' | 'past'> & { notify: number; called: number; joined_at: number }>(`SELECT c.id,c.name,c.owner_id owner,c.report_ratio ratio,x.notify,x.joined_at,${unread(R)} unread,${called(R)} called,CASE WHEN m.deleted_at IS NULL THEN m.kind ELSE 'deleted' END kind,CASE WHEN m.deleted_at IS NULL THEN substr(m.body,1,80) ELSE '' END last,coalesce(m.at,x.joined_at) at,m.sender_id,
    (SELECT due FROM photo_expiry p WHERE p.room=${R}) photos_due
    FROM circle_members x JOIN circles c ON c.id=x.circle_id LEFT JOIN messages m ON m.id=(SELECT max(id) FROM messages n WHERE n.room=${R} AND n.kind<>'note' AND n.id>x.since) WHERE x.user_id=? AND x.left_at IS NULL`, uid, uid, uid, uid, `%@{${uid}}%`, uid);
  if (!rows.length) return [];
  const all = await db.all<{ cid: number; id: number; name: string; avatar: string | null; admin: number; muted_at: number | null; left_at: number | null }>(`SELECT x.circle_id cid,x.user_id id,u.name,u.avatar,x.admin,x.muted_at,x.left_at FROM circle_members x JOIN users u ON u.id=x.user_id WHERE x.circle_id IN (${rows.map(r => Number(r.id)).join(',')}) ORDER BY x.joined_at,x.user_id`);
  return rows.map(({ notify, joined_at, ...r }) => {
    const mine = all.filter(p => p.cid === r.id), one = (p: typeof all[number]) => ({ id: p.id, name: p.name, avatar: p.avatar });
    return { ...r, called: !!r.called, notify: NOTIFY[notify], people: mine.filter(p => !p.left_at).map(p => ({ ...one(p), admin: !!p.admin, muted: !!p.muted_at })), past: mine.filter(p => p.left_at! > joined_at).map(one) }; // past: people who left, whose names are still needed for old messages
  });
}
// A group with nobody left: photos and recordings are not kept
export const circleEnd = (db: Db, id: number, at: number) => purge(db, 's:' + id, at, true);
// Leave every group when an account is deleted. q goes into the same batch; call told afterwards to notify the people in the groups
export async function leaveCircles(c: Ctx, uid: number): Promise<{ q: Stmt[]; told: () => Promise<void> }> {
  const { db, hub } = c.var, mine = await db.all<{ id: number; owner_id: number }>('SELECT c.id,c.owner_id FROM circle_members x JOIN circles c ON c.id=x.circle_id WHERE x.user_id=? AND x.left_at IS NULL', uid), at = now(), q: Stmt[] = [], left: number[] = [];
  if (!mine.length) return { q, told: async () => {} };
  const mates = await db.all<{ cid: number; id: number; admin: number }>(`SELECT circle_id cid,user_id id,admin FROM circle_members WHERE left_at IS NULL AND user_id<>? AND circle_id IN (${mine.map(g => Number(g.id)).join(',')}) ORDER BY joined_at,user_id`, uid);
  for (const g of mine) { const rest = mates.filter(m => m.cid === g.id); if (!rest.length) q.push(...circleEnd(db, g.id, at)); else { left.push(g.id); if (g.owner_id === uid) q.push(db.q('UPDATE circles SET owner_id=? WHERE id=?', heir(rest), g.id)); } }
  return { q: [db.q('UPDATE circle_members SET left_at=?,admin=0 WHERE user_id=? AND left_at IS NULL', at, uid), ...q], told: async () => { for (const id of left) await judge(c, id); await hub.emit([...new Set(mates.map(m => m.id))], { t: 'circle' }); } };
}

// ---------- Reports in groups: the same rules as trips (shared/report.ts), with the ratio set by the group owner ----------
export const PENDING = "FROM room_reports r JOIN circle_members m ON m.circle_id=? AND m.user_id=r.reporter_id AND m.left_at IS NULL WHERE r.room=? AND r.closed_at IS NULL"; // Reports from people who left do not count
// Ratio reached: mute, and hide every message reported this round. Checked after each report, ratio change and departure
export async function judge(c: Ctx, id: number) {
  const { db, hub } = c.var, room = 's:' + id, [[g], list, rows] = lists(await db.batch([
    db.q<Base>('SELECT id,name,owner_id owner,report_ratio ratio FROM circles WHERE id=?', id),
    db.q<Pick<Mate, 'id' | 'admin' | 'muted_at' | 'name'>>('SELECT x.user_id id,x.admin,x.muted_at,u.name FROM circle_members x JOIN users u ON u.id=x.user_id WHERE x.circle_id=? AND x.left_at IS NULL ORDER BY x.joined_at,x.user_id', id),
    db.q<{ id: number; n: number }>(`SELECT r.target_id id,count(DISTINCT r.reporter_id) n ${PENDING} GROUP BY r.target_id`, id, room)])), users = list.map(x => x.id), at = now(), min = needed(g.ratio, list.length - 1), all = { ...g, list };
  for (const { id: uid, n } of rows) {
    const m = list.find(x => x.id === uid); if (!m || n < min) continue;
    const ids = await db.all<{ id: number }>('SELECT DISTINCT message_id id FROM room_reports WHERE room=? AND target_id=? AND closed_at IS NULL AND message_id IS NOT NULL', room, uid);
    await db.batch([db.q("UPDATE room_reports SET closed_at=?,outcome='muted' WHERE room=? AND target_id=? AND closed_at IS NULL", m.muted_at || at, room, uid), ...(m.muted_at ? [] : [db.q('UPDATE circle_members SET muted_at=?,mutes=mutes+1 WHERE circle_id=? AND user_id=?', at, id, uid)])]);
    for (const x of ids) await hub.emit(users, { t: 'flag', room, id: x.id, on: true });
    if (m.muted_at) continue;
    await postNote(c, id, users, { a: 'mute', n: g.ratio }, uid); // Recorded under the muted person; never write who reported
    push(c, [uid], (t, nick, to) => ({ title: circleTitle(all, t, nick, to), body: t('You were reported by {ratio}% and have been muted. Ask the group owner or an admin to lift it.', { ratio: g.ratio }), url: '/s/' + id, tag: 'mute:' + room }), users);
    push(c, list.filter(x => x.id !== uid && (x.admin || x.id === g.owner)).map(x => x.id), (t, nick, to) => ({ title: circleTitle(all, t, nick, to), body: t('{name} was reported by {ratio}% of members and is now muted', { name: nick(uid, m.name), ratio: g.ratio }), url: '/s/' + id, tag: `mute:${room}:${uid}` }), users);
  }
}
