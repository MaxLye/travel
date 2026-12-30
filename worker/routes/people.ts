// 团员之间：检举与禁言、匿名评价。两者都不会告诉任何人是谁做的，回应里不能带出 reporter_id / author_id；要反查只能看资料库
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
// 还没结束的检举；已离团的人检举的不算
const PENDING = "FROM reports r JOIN members m ON m.group_id=r.group_id AND m.user_id=r.reporter_id AND m.status='active' WHERE r.group_id=? AND r.closed_at IS NULL";
const LIVE = "(outcome IS NULL OR outcome='muted')"; // 还算数的检举
const open = (c: Ctx, gid: number) => access(c, gid, true); // 检举与禁言管的是聊天，锁团后照常
async function find(c: Ctx, enter = access) {
  const gid = num(c, 'gid'), uid = num(c, 'uid'), a = await enter(c, gid), t = await c.var.db.get<{ status: MemberStatus; muted_at: number | null; mutes: number; name: string }>('SELECT m.status,m.muted_at,m.mutes,u.name FROM members m JOIN users u ON u.id=m.user_id WHERE m.group_id=? AND m.user_id=? AND u.is_ward=0', gid, uid);
  need(t, 404, '找不到这位团员');
  return { ...a, gid, uid, t, self: uid === c.var.user.id };
}

// ---------- 检举与禁言 ----------
// 看有没有人达到门槛；检举、改比例、有人离团之后都要看一次。达到了就禁言，这一轮被检举的讯息同时遮住、不能删
// 已经在禁言的，再有人检举其他讯息也照同一个门槛，达到了只遮讯息，不重复禁言
export async function judge(c: Ctx, gid: number) {
  const { db, hub } = c.var, [g, list, rows] = [(await db.get<{ name: string; owner_id: number; ratio: number }>('SELECT name,owner_id,report_ratio ratio FROM trip_groups WHERE id=?', gid))!, await formal(db, gid), await db.all<{ id: number; n: number }>(`SELECT r.target_id id,count(DISTINCT r.reporter_id) n ${PENDING} GROUP BY r.target_id`, gid)];
  const voters = list.length - 1, min = needed(g.ratio, voters), hit = rows.map(r => ({ ...list.find(m => m.id === r.id)!, n: r.n })).filter(m => m.id && m.n >= min), at = now();
  for (const m of hit) {
    const ids = await db.all<{ id: number }>('SELECT DISTINCT message_id id FROM reports WHERE group_id=? AND target_id=? AND closed_at IS NULL AND message_id IS NOT NULL', gid, m.id);
    await db.batch([
      db.q("UPDATE reports SET closed_at=?,outcome='muted' WHERE group_id=? AND target_id=? AND closed_at IS NULL", m.muted_at || at, gid, m.id),
      ...(m.muted_at ? [] : [db.q('UPDATE members SET muted_at=?,mutes=mutes+1 WHERE group_id=? AND user_id=?', at, gid, m.id),
        log(db, gid, m.id, 'member.mute', m.id, { ratio: g.ratio, count: m.n, need: min })])]); // 记成本人，不能写检举的人
    const users = ids.length ? await activeIds(db, gid) : []; for (const { id } of ids) await hub.emit(users, { t: 'flag', room: 'g:' + gid, id, on: true });
    if (m.muted_at) continue;
    push(c, [m.id], t => ({ title: g.name, body: t('你被检举达到 {ratio}%，已被禁言。请团主或管理组员解除', { ratio: g.ratio }), url: `/g/${gid}/chat`, tag: 'mute:' + gid }));
    push(c, list.filter(x => x.id !== m.id && (x.can_members || x.id === g.owner_id)).map(x => x.id), (t, nick) => ({ title: g.name, body: t('{name} 被检举达到 {ratio}%，已被禁言', { name: nick(m.id, m.name), ratio: g.ratio }), url: `/g/${gid}/members`, tag: `mute:${gid}:${m.id}` }), [m.id]);
  }
  if (hit.length) await changed(c, gid);
}
async function status(c: Ctx, { gid, uid, g, canMem }: Awaited<ReturnType<typeof find>>): Promise<ReportInfo> {
  const { db, user } = c.var, t = (await db.get<{ status: MemberStatus; muted_at: number | null; mutes: number }>('SELECT status,muted_at,mutes FROM members WHERE group_id=? AND user_id=?', gid, uid))!, voters = (await formal(db, gid)).filter(m => m.id !== uid).length, who = new Set((await db.all<{ id: number }>(`SELECT r.reporter_id id ${PENDING} AND r.target_id=?`, gid, uid)).map(r => r.id));
  const told = await db.all<{ id: number }>(`SELECT DISTINCT message_id id FROM reports WHERE group_id=? AND target_id=? AND reporter_id=? AND message_id IS NOT NULL AND ${LIVE}`, gid, uid, user.id); // 自己检举过的讯息
  // 理由只给能解除的人看，而且不带是谁写的
  const why = t.muted_at && canMem ? await db.all<{ reason: string; message_id: number | null }>("SELECT reason,message_id FROM reports WHERE group_id=? AND target_id=? AND closed_at=? AND outcome='muted' ORDER BY reason,message_id", gid, uid, t.muted_at) : [];
  return { left: t.status !== 'active', ratio: g.report_ratio, voters, need: needed(g.report_ratio, voters), enough: voters >= MIN_REPORTS, count: who.size, mine: who.has(user.id), told: told.map(r => r.id), muted: !!t.muted_at, mutes: t.mutes, why: why.filter(w => w.reason || w.message_id) };
}
people.get('/groups/:gid/members/:uid/report', async c => { const a = await find(c); need(!a.self, 403, '不能检举自己'); return c.json(await status(c, a)); });
people.post('/groups/:gid/members/:uid/report', async c => {
  const { db, user, body } = c.var, a = await find(c, open), { gid, uid, t } = a, reason = str(body.reason, 300, '原因', false) || '', mid = Number(body.message_id) || null; need(!a.self, 403, '不能检举自己'); await limit(c, 'report:' + user.id, 30, 36e5);
  need(t.status === 'active', 404, '找不到这位团员'); need(!t.muted_at || mid, 400, '这位团员已经被禁言了'); need((await status(c, a)).enough, 400, '人数太少，至少要有 3 位正式团员才能检举');
  need(!mid || await db.get('SELECT 1 FROM messages WHERE id=? AND room=? AND sender_id=? AND deleted_at IS NULL', mid, 'g:' + gid, uid), 400, '找不到这则讯息');
  // 同一个人可以检举好几则讯息，但人数只算一个；同一则只能检举一次。已经禁言的，其他讯息照样能检举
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
  need(canMem, 403, '只有团主或管理组员可以解除禁言'); need(!self, 403, '不能解除自己的禁言，请另一位管理组员帮忙'); need(t.muted_at, 400, '这位团员没有被禁言');
  // 解除后从零开始算：禁言期间还没达到门槛的检举一起结束
  await db.batch([db.q('UPDATE members SET muted_at=NULL WHERE group_id=? AND user_id=?', gid, uid), db.q("UPDATE reports SET closed_at=?,outcome='lapsed' WHERE group_id=? AND target_id=? AND closed_at IS NULL", now(), gid, uid), log(db, gid, user.id, 'member.unmute', uid, {})]);
  await changed(c, gid); if (t.status === 'active') push(c, [uid], s => ({ title: g.name, body: s('禁言已解除，你可以继续发言了'), url: `/g/${gid}/chat`, tag: 'mute:' + gid }));
  return c.json({ ok: true });
});
people.put('/groups/:gid/report-ratio', async c => {
  const { db, user, body } = c.var, gid = num(c, 'gid'), { g, owner } = await access(c, gid), v = body.ratio as number;
  need(owner, 403, '只有团主可以设定检举比例'); need(Number.isInteger(v) && v >= 1 && v <= 100, 400, '检举比例要在 1% 到 100% 之间');
  if (v !== g.report_ratio) { await db.batch([db.q('UPDATE trip_groups SET report_ratio=? WHERE id=?', v, gid), log(db, gid, user.id, 'group.report_ratio', gid, { before: g.report_ratio, after: v })]); await judge(c, gid); await changed(c, gid); }
  return c.json({ ok: true });
});

// ---------- 匿名评价 ----------
// 看得到这位团员在所有团收到的评价，但不说是哪一团；日期只到「天」，免得从时间猜出是谁
people.get('/groups/:gid/members/:uid/reviews', async c => {
  const { db, user } = c.var, { gid, uid, self, t, g } = await find(c);
  const [rows, sums] = lists(await db.batch([
    db.q<{ stars: number; body: string; at: number; author_id: number; group_id: number }>('SELECT stars,body,at,author_id,group_id FROM reviews WHERE target_id=? AND ended_at IS NULL ORDER BY id DESC LIMIT 200', uid),
    db.q<{ stars: number; n: number }>('SELECT stars,count(*) n FROM reviews WHERE target_id=? AND ended_at IS NULL GROUP BY stars', uid)]));
  const by = [1, 2, 3, 4, 5].map(s => sums.find(r => r.stars === s)?.n || 0), count = by.reduce((s, n) => s + n, 0), own = rows.find(r => r.author_id === user.id && r.group_id === gid) || await db.get<{ stars: number; body: string }>('SELECT stars,body FROM reviews WHERE group_id=? AND target_id=? AND author_id=? AND ended_at IS NULL', gid, uid, user.id);
  return c.json({ count, by, avg: count ? Math.round(by.reduce((s, n, i) => s + n * (i + 1), 0) / count * 10) / 10 : null, can: !self && t.status === 'active' && !g.locked_at, mine: own ? { stars: own.stars, body: own.body } : null,
    items: rows.map(r => ({ stars: r.stars, body: r.body, day: dayOf(r.at), mine: r.author_id === user.id })) } satisfies Reviews);
});
for (const on of [true, false]) people[on ? 'put' : 'delete']('/groups/:gid/members/:uid/review', async c => {
  const { db, user, body } = c.var, { gid, uid, self, t } = await find(c), at = now(); need(!self, 403, '不能给自己打分'); await limit(c, 'review:' + user.id, 60, 36e5);
  const old = db.q('UPDATE reviews SET ended_at=? WHERE group_id=? AND target_id=? AND author_id=? AND ended_at IS NULL', at, gid, uid, user.id); if (!on) { await db.batch([old]); return c.json({ ok: true }); }
  need(t.status === 'active', 404, '找不到这位团员'); need(Number.isInteger(body.stars) && (body.stars as number) >= 1 && (body.stars as number) <= 5, 400, '请选 1 到 5 颗星'); const text = str(body.body, 500, '评论', false) || '';
  const was = await db.get<{ stars: number; body: string }>('SELECT stars,body FROM reviews WHERE group_id=? AND target_id=? AND author_id=? AND ended_at IS NULL', gid, uid, user.id);
  if (!was || was.stars !== body.stars || was.body !== text) await db.batch([old, db.q('INSERT INTO reviews(group_id,target_id,author_id,stars,body,at) VALUES(?,?,?,?,?,?)', gid, uid, user.id, body.stars as number, text, at)]);
  return c.json({ ok: true });
});
