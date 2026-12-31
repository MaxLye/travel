// Queries and permissions shared by the routes
import { LOCKED } from '../shared/expense.ts';
import { FIRST, toLang } from '../shared/i18n/index.ts';
import type { Rates } from '../shared/types.ts';
import { need, now, rows } from './util.ts';
import type { AnyCtx, Arg, Ctx, Db, GroupRow, MemberRow } from './types.ts';

// The language the page is showing; if it does not say, the account's setting, then the default
export const langOf = (c: AnyCtx) => toLang(c.req.header('x-lang')) ?? toLang(c.var.user?.lang) ?? FIRST;

// Members only. A locked trip is read only, so it is blocked here for everything; only what still works after locking (chat, reports, own notification settings, the owner recording repayments, unlocking) passes open
export async function access(c: Ctx, gid: number, open = false) {
  const { db, user } = c.var, uid = user.id;
  const [[row], [m]] = rows(await db.batch([
    db.q<GroupRow>('SELECT * FROM trip_groups WHERE id=?', gid),
    db.q<MemberRow>("SELECT * FROM members WHERE group_id=? AND user_id=? AND status='active'", gid, uid)]));
  need(row && m, 404, 'Can’t find this trip, or you’re not a member.'); need(open || c.req.method === 'GET' || !row.locked_at, 403, LOCKED);
  const g = { ...row, rates: JSON.parse(row.rates) as Rates };
  const owner = g.owner_id === uid;
  return { g, m, owner, canExp: owner || !!m.can_expenses, canMem: owner || !!m.can_members, canSpot: owner || !!m.can_spots };
}
export type Access = Awaited<ReturnType<typeof access>>;
// The message was reported and the ratio was reached: hidden and cannot be deleted, under the same condition as muting. a is the alias for messages
export const flagged = (a: string) => `(EXISTS(SELECT 1 FROM reports f WHERE f.message_id=${a}.id AND f.outcome='muted') OR EXISTS(SELECT 1 FROM room_reports f WHERE f.message_id=${a}.id AND f.outcome='muted'))`;
// Whose names I can see: my own, people in the same trip (including those who left), people I have messaged, people in the same group (including those who left later)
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
// Only moves forward, never back; returns two statements to put in the same batch
export const markRead = (db: Db, room: string, uid: number, id: Arg) => [
  db.q('UPDATE room_reads SET last_id=? WHERE room=? AND user_id=? AND last_id<?', id, room, uid, id),
  db.q('INSERT INTO room_reads(room,user_id,last_id) SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM room_reads WHERE room=? AND user_id=?)', room, uid, id, room, uid)];
export const bytes = (c: Ctx) => c.var.body as unknown as Buffer; // For routes that take raw files (see RAW in app.ts), body is the whole file
export const num = (c: AnyCtx, k: string) => { const v = c.req.param(k) || ''; need(/^[1-9]\d{0,14}$/.test(v), 404, 'Not found.'); return Number(v); }; // Only as we write them ourselves: 1e0 or 0x1 would not match the paths in app.ts
export async function sendFile(c: Ctx, key: string, type: string) {
  const f = await c.env.FILES.get(key);
  need(f, 404, 'File not found.');
  return new Response(f.body as BodyInit, { headers: { 'Content-Type': type, 'Content-Length': String(f.size) } });
}
