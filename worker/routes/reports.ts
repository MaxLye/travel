// Reports in groups and direct messages (trips are in people.ts). Groups use the same ratio as trips, and responses must not say who reported;
// a direct message has only two people, so one report is enough: the other person cannot send any more, and the reported message is hidden and cannot be deleted by them until the report is withdrawn
import { Hono } from 'hono';
import { MIN_REPORTS, needed } from '../../shared/report.ts';
import { limit, need, now, str } from '../util.ts';
import { num } from '../common.ts';
import { PENDING, judge } from '../circles.ts';
import { roomAccess, type RoomAccess } from './chat.ts';
import type { CircleAccess } from '../circles.ts';
import type { DmReport, ReportInfo } from '../../shared/types.ts';
import type { AppEnv, Ctx } from '../types.ts';

export const reports = new Hono<AppEnv>();
const LIVE = "(outcome IS NULL OR outcome='muted')", OPEN = 'room=? AND target_id=? AND reporter_id=? AND closed_at IS NULL';
type Found = Omit<RoomAccess, 'circle'> & { room: string; uid: number; t: { id: number; muted_at?: number | null } } & ({ dm: true; circle?: undefined } | { dm: false; circle: CircleAccess });
async function find(c: Ctx): Promise<Found> {
  const room = c.req.param('room')!, uid = num(c, 'uid'), a = await roomAccess(c, room); need(!a.gid, 404, 'Conversation not found.');
  const t = a.circle ? a.circle.list.find(x => x.id === uid) : uid === a.peer && { id: uid }; need(uid !== c.var.user.id, 403, 'You can’t report yourself.'); need(t, 404, 'This person is no longer in the group.');
  return { ...a, room, uid, t, dm: !a.circle } as Found;
}
async function status(c: Ctx, { room, uid, dm, circle: s }: Found): Promise<ReportInfo | DmReport> {
  const { db, user } = c.var, told = (await db.all<{ id: number }>(`SELECT DISTINCT message_id id FROM room_reports WHERE room=? AND target_id=? AND reporter_id=? AND message_id IS NOT NULL AND ${LIVE}`, room, uid, user.id)).map(r => r.id);
  if (dm) return { dm, told, mine: !!await db.get(`SELECT 1 FROM room_reports WHERE ${OPEN}`, room, uid, user.id) };
  const t = (await db.get<{ muted_at: number | null; mutes: number }>('SELECT muted_at,mutes FROM circle_members WHERE circle_id=? AND user_id=?', s.id, uid))!, voters = s.list.length - 1, who = new Set((await db.all<{ id: number }>(`SELECT r.reporter_id id ${PENDING} AND r.target_id=?`, s.id, room, uid)).map(r => r.id));
  const why = t.muted_at && s.man ? await db.all<{ reason: string; message_id: number | null }>("SELECT reason,message_id FROM room_reports WHERE room=? AND target_id=? AND closed_at=? AND outcome='muted' ORDER BY reason,message_id", room, uid, t.muted_at) : [];
  return { ratio: s.ratio, voters, need: needed(s.ratio, voters), enough: voters >= MIN_REPORTS, count: who.size, mine: who.has(user.id), told, muted: !!t.muted_at, mutes: t.mutes, can: s.man, why: why.filter(w => (w.reason || w.message_id) && !(w.message_id! <= s.me.since && w.message_id)) };
}
reports.get('/rooms/:room/members/:uid/report', async c => c.json(await status(c, await find(c))));
reports.post('/rooms/:room/members/:uid/report', async c => {
  const { db, user, body, hub } = c.var, a = await find(c), { room, uid, dm, t } = a, reason = str(body.reason, 300, 'Reason', false) || '', mid = Number(body.message_id) || null; await limit(c, 'report:' + user.id, 30, 36e5);
  if (dm) need(mid, 400, 'Report this person from one of their messages.'); else { need(!t.muted_at || mid, 400, 'This person is already muted.'); need(a.circle.list.length > MIN_REPORTS, 400, 'Too few people. A group needs at least 3 to report someone.'); }
  need(!mid || await db.get("SELECT 1 FROM messages WHERE id=? AND id>? AND room=? AND sender_id=? AND kind<>'note' AND deleted_at IS NULL", mid, a.since || 0, room, uid), 400, 'That message wasn’t found.');
  const dup = mid ? await db.get(`SELECT 1 FROM room_reports WHERE room=? AND target_id=? AND reporter_id=? AND message_id=? AND ${LIVE}`, room, uid, user.id, mid) : await db.get(`SELECT 1 FROM room_reports WHERE ${OPEN}`, room, uid, user.id);
  if (!dup) {
    await db.run('INSERT INTO room_reports(room,target_id,reporter_id,message_id,reason,at,outcome) VALUES(?,?,?,?,?,?,?)', room, uid, user.id, mid, reason, now(), dm ? 'muted' : null);
    if (dm) { await hub.emit(a.users, { t: 'flag', room, id: mid!, on: true }); await hub.emit(a.users, { t: 'peer', room }); } else await judge(c, a.circle.id);
  }
  return c.json(await status(c, a));
});
// Withdraw: in groups only before it counts; in direct messages any time, and the message shows again
reports.delete('/rooms/:room/members/:uid/report', async c => {
  const { db, user, hub } = c.var, a = await find(c), { room, uid, dm } = a, ids = dm ? await db.all<{ id: number }>(`SELECT DISTINCT message_id id FROM room_reports WHERE ${OPEN}`, room, uid, user.id) : [];
  await db.run(`UPDATE room_reports SET closed_at=?,outcome='withdrawn' WHERE ${OPEN}`, now(), room, uid, user.id);
  for (const { id } of ids) await hub.emit(a.users, { t: 'flag', room, id, on: false }); if (dm) await hub.emit(a.users, { t: 'peer', room });
  return c.json(await status(c, a));
});
