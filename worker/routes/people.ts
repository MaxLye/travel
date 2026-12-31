// Between members: reports and mutes, anonymous reviews. Neither ever tells anyone who did it, so responses must not include reporter_id / author_id; only the database can tell
import { Hono } from 'hono';
import { dayOf } from '../../shared/keep.ts';
import { MIN_REPORTS, needed } from '../../shared/report.ts';
import { limit, need, now, rows as lists, str } from '../util.ts';
import { access, activeIds, changed, log, num } from '../common.ts';
import { push } from '../push.ts';
import type { MemberStatus, ReportInfo, Reviews } from '../../shared/types.ts';
import type { AppEnv, Ctx, Db } from '../types.ts';

export const people = new Hono<AppEnv>();
const formal = (db: Db, gid: number) => db.all<{ id: number; can_members: number; muted_at: number | null; name: string }>("SELECT m.user_id id,m.can_members,m.muted_at,u.name FROM members m JOIN users u ON u.id=m.user_id WHERE m.group_id=? AND m.status='active' AND u.is_ward=0", gid);
// Reports that are still open; those from people who left do not count
const PENDING = "FROM reports r JOIN members m ON m.group_id=r.group_id AND m.user_id=r.reporter_id AND m.status='active' WHERE r.group_id=? AND r.closed_at IS NULL";
const LIVE = "(outcome IS NULL OR outcome='muted')"; // Reports that still count
const open = (c: Ctx, gid: number) => access(c, gid, true); // Reports and mutes are about chat, so they work after locking too
async function find(c: Ctx, enter = access) {
  const gid = num(c, 'gid'), uid = num(c, 'uid'), a = await enter(c, gid), t = await c.var.db.get<{ status: MemberStatus; muted_at: number | null; mutes: number; name: string }>('SELECT m.status,m.muted_at,m.mutes,u.name FROM members m JOIN users u ON u.id=m.user_id WHERE m.group_id=? AND m.user_id=? AND u.is_ward=0', gid, uid);
  need(t, 404, 'Member not found.');
  return { ...a, gid, uid, t, self: uid === c.var.user.id };
}

// ---------- Reports and mutes ----------
// Checks whether anyone reached the threshold, after each report, ratio change and departure. If so they are muted, and the messages reported this round are hidden and cannot be deleted
// If they are already muted and more messages are reported, the same threshold applies, but it only hides messages and does not mute again
export async function judge(c: Ctx, gid: number) {
  const { db, hub } = c.var, [g, list, rows] = [(await db.get<{ name: string; owner_id: number; ratio: number }>('SELECT name,owner_id,report_ratio ratio FROM trip_groups WHERE id=?', gid))!, await formal(db, gid), await db.all<{ id: number; n: number }>(`SELECT r.target_id id,count(DISTINCT r.reporter_id) n ${PENDING} GROUP BY r.target_id`, gid)];
  const voters = list.length - 1, min = needed(g.ratio, voters), hit = rows.map(r => ({ ...list.find(m => m.id === r.id)!, n: r.n })).filter(m => m.id && m.n >= min), at = now();
  for (const m of hit) {
    const ids = await db.all<{ id: number }>('SELECT DISTINCT message_id id FROM reports WHERE group_id=? AND target_id=? AND closed_at IS NULL AND message_id IS NOT NULL', gid, m.id);
    await db.batch([
      db.q("UPDATE reports SET closed_at=?,outcome='muted' WHERE group_id=? AND target_id=? AND closed_at IS NULL", m.muted_at || at, gid, m.id),
      ...(m.muted_at ? [] : [db.q('UPDATE members SET muted_at=?,mutes=mutes+1 WHERE group_id=? AND user_id=?', at, gid, m.id),
        log(db, gid, m.id, 'member.mute', m.id, { ratio: g.ratio, count: m.n, need: min })])]); // Recorded under the muted person; never write who reported
    const users = ids.length ? await activeIds(db, gid) : []; for (const { id } of ids) await hub.emit(users, { t: 'flag', room: 'g:' + gid, id, on: true });
    if (m.muted_at) continue;
    push(c, [m.id], t => ({ title: g.name, body: t('You were reported by {ratio}% of members and are now muted. Ask the owner or a member manager to lift it', { ratio: g.ratio }), url: `/g/${gid}/chat`, tag: 'mute:' + gid }));
    push(c, list.filter(x => x.id !== m.id && (x.can_members || x.id === g.owner_id)).map(x => x.id), (t, nick) => ({ title: g.name, body: t('{name} was reported by {ratio}% of members and is now muted', { name: nick(m.id, m.name), ratio: g.ratio }), url: `/g/${gid}/members`, tag: `mute:${gid}:${m.id}` }), [m.id]);
  }
  if (hit.length) await changed(c, gid);
}
async function status(c: Ctx, { gid, uid, g, canMem }: Awaited<ReturnType<typeof find>>): Promise<ReportInfo> {
  const { db, user } = c.var, t = (await db.get<{ status: MemberStatus; muted_at: number | null; mutes: number }>('SELECT status,muted_at,mutes FROM members WHERE group_id=? AND user_id=?', gid, uid))!, voters = (await formal(db, gid)).filter(m => m.id !== uid).length, who = new Set((await db.all<{ id: number }>(`SELECT r.reporter_id id ${PENDING} AND r.target_id=?`, gid, uid)).map(r => r.id));
  const told = await db.all<{ id: number }>(`SELECT DISTINCT message_id id FROM reports WHERE group_id=? AND target_id=? AND reporter_id=? AND message_id IS NOT NULL AND ${LIVE}`, gid, uid, user.id); // Messages I have reported
  // Reasons are only shown to those who can lift the mute, without saying who wrote them
  const why = t.muted_at && canMem ? await db.all<{ reason: string; message_id: number | null }>("SELECT reason,message_id FROM reports WHERE group_id=? AND target_id=? AND closed_at=? AND outcome='muted' ORDER BY reason,message_id", gid, uid, t.muted_at) : [];
  return { left: t.status !== 'active', ratio: g.report_ratio, voters, need: needed(g.report_ratio, voters), enough: voters >= MIN_REPORTS, count: who.size, mine: who.has(user.id), told: told.map(r => r.id), muted: !!t.muted_at, mutes: t.mutes, why: why.filter(w => w.reason || w.message_id) };
}
people.get('/groups/:gid/members/:uid/report', async c => { const a = await find(c); need(!a.self, 403, 'You can’t report yourself.'); return c.json(await status(c, a)); });
people.post('/groups/:gid/members/:uid/report', async c => {
  const { db, user, body } = c.var, a = await find(c, open), { gid, uid, t } = a, reason = str(body.reason, 300, 'Reason', false) || '', mid = Number(body.message_id) || null; need(!a.self, 403, 'You can’t report yourself.'); await limit(c, 'report:' + user.id, 30, 36e5);
  need(t.status === 'active', 404, 'Member not found.'); need(!t.muted_at || mid, 400, 'This member is already muted.'); need((await status(c, a)).enough, 400, 'Too few people. Reporting needs at least 3 members with accounts.');
  need(!mid || await db.get('SELECT 1 FROM messages WHERE id=? AND room=? AND sender_id=? AND deleted_at IS NULL', mid, 'g:' + gid, uid), 400, 'That message wasn’t found.');
  // Someone can report several messages but counts as one person, and each message only once. Other messages can still be reported while the person is muted
  const dup = mid ? await db.get(`SELECT 1 FROM reports WHERE group_id=? AND target_id=? AND reporter_id=? AND message_id=? AND ${LIVE}`, gid, uid, user.id, mid)
    : await db.get('SELECT 1 FROM reports WHERE group_id=? AND target_id=? AND reporter_id=? AND closed_at IS NULL', gid, uid, user.id);
  if (!dup) {
    await db.run('INSERT INTO reports(group_id,target_id,reporter_id,message_id,reason,at) VALUES(?,?,?,?,?,?)', gid, uid, user.id, mid, reason, now());
    await judge(c, gid);
  }
  return c.json(await status(c, a));
});
people.delete('/groups/:gid/members/:uid/report', async c => {
  const a = await find(c, open);
  await c.var.db.run("UPDATE reports SET closed_at=?,outcome='withdrawn' WHERE group_id=? AND target_id=? AND reporter_id=? AND closed_at IS NULL", now(), a.gid, a.uid, c.var.user.id);
  return c.json(a.self ? { ok: true } : await status(c, a));
});
people.post('/groups/:gid/members/:uid/unmute', async c => {
  const { db, user } = c.var, { gid, uid, t, g, canMem, self } = await find(c, open);
  need(canMem, 403, 'Only the owner or a member manager can unmute.'); need(!self, 403, 'You can’t unmute yourself. Ask another member manager.'); need(t.muted_at, 400, 'This member isn’t muted.');
  // Start from zero after a mute is lifted: reports that had not reached the threshold end as well
  await db.batch([db.q('UPDATE members SET muted_at=NULL WHERE group_id=? AND user_id=?', gid, uid), db.q("UPDATE reports SET closed_at=?,outcome='lapsed' WHERE group_id=? AND target_id=? AND closed_at IS NULL", now(), gid, uid), log(db, gid, user.id, 'member.unmute', uid, {})]);
  await changed(c, gid); if (t.status === 'active') push(c, [uid], s => ({ title: g.name, body: s('You’re no longer muted and can post again'), url: `/g/${gid}/chat`, tag: 'mute:' + gid }));
  return c.json({ ok: true });
});
people.put('/groups/:gid/report-ratio', async c => {
  const { db, user, body } = c.var, gid = num(c, 'gid'), { g, owner } = await access(c, gid), v = body.ratio as number;
  need(owner, 403, 'Only the owner can set the share needed for reports.'); need(Number.isInteger(v) && v >= 1 && v <= 100, 400, 'The share must be between 1% and 100%.');
  if (v !== g.report_ratio) { await db.batch([db.q('UPDATE trip_groups SET report_ratio=? WHERE id=?', v, gid), log(db, gid, user.id, 'group.report_ratio', gid, { before: g.report_ratio, after: v })]); await judge(c, gid); await changed(c, gid); }
  return c.json({ ok: true });
});

// ---------- Anonymous reviews ----------
// Shows the reviews this member got in every trip, without saying which one; dates only show the day, so nobody can work out who from the time
export async function reviewsOf(c: Ctx, gid: number, uid: number, can: boolean): Promise<Reviews> {
  const { db, user } = c.var;
  const [rows, sums] = lists(await db.batch([
    db.q<{ stars: number; body: string; at: number; author_id: number; group_id: number }>('SELECT stars,body,at,author_id,group_id FROM reviews WHERE target_id=? AND ended_at IS NULL ORDER BY id DESC LIMIT 200', uid),
    db.q<{ stars: number; n: number }>('SELECT stars,count(*) n FROM reviews WHERE target_id=? AND ended_at IS NULL GROUP BY stars', uid)]));
  const by = [1, 2, 3, 4, 5].map(s => sums.find(r => r.stars === s)?.n || 0), count = by.reduce((s, n) => s + n, 0), own = rows.find(r => r.author_id === user.id && r.group_id === gid) || await db.get<{ stars: number; body: string }>('SELECT stars,body FROM reviews WHERE group_id=? AND target_id=? AND author_id=? AND ended_at IS NULL', gid, uid, user.id);
  return { count, by, avg: count ? Math.round(by.reduce((s, n, i) => s + n * (i + 1), 0) / count * 10) / 10 : null, can, mine: own ? { stars: own.stars, body: own.body } : null,
    items: rows.map(r => ({ stars: r.stars, body: r.body, day: dayOf(r.at), mine: r.author_id === user.id })) };
}
people.get('/groups/:gid/members/:uid/reviews', async c => { const { gid, uid, self, t, g } = await find(c); return c.json(await reviewsOf(c, gid, uid, !self && t.status === 'active' && !g.locked_at)); });
for (const on of [true, false]) people[on ? 'put' : 'delete']('/groups/:gid/members/:uid/review', async c => {
  const { db, user, body } = c.var, { gid, uid, self, t } = await find(c), at = now(); need(!self, 403, 'You can’t rate yourself.'); await limit(c, 'review:' + user.id, 60, 36e5);
  const old = db.q('UPDATE reviews SET ended_at=? WHERE group_id=? AND target_id=? AND author_id=? AND ended_at IS NULL', at, gid, uid, user.id); if (!on) { await db.batch([old]); return c.json({ ok: true }); }
  need(t.status === 'active', 404, 'Member not found.'); need(Number.isInteger(body.stars) && (body.stars as number) >= 1 && (body.stars as number) <= 5, 400, 'Please choose 1 to 5 stars.'); const text = str(body.body, 500, 'Comment', false) || '';
  const was = await db.get<{ stars: number; body: string }>('SELECT stars,body FROM reviews WHERE group_id=? AND target_id=? AND author_id=? AND ended_at IS NULL', gid, uid, user.id);
  if (!was || was.stars !== body.stars || was.body !== text) await db.batch([old, db.q('INSERT INTO reviews(group_id,target_id,author_id,stars,body,at) VALUES(?,?,?,?,?,?)', gid, uid, user.id, body.stars as number, text, at)]);
  return c.json({ ok: true });
});
