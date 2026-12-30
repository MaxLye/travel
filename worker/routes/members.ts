import { Hono } from 'hono';
import { balances, handOver } from '../../shared/calc.ts';
import { ints, limit, need, newId, now, rows as lists, str, token, wardId } from '../util.ts';
import { access, activeIds, canInvite, changed, log, markRead, num, userName } from '../common.ts';
import { push } from '../push.ts';
import { judge } from './people.ts';
import { stopPlaces } from './places.ts';
import type { Expense, Invite, JoinInfo } from '../../shared/types.ts';
import type { AppEnv, Body, Db, MemberRow, OpenEnv, Stmt } from '../types.ts';

export const members = new Hono<AppEnv>();
const activeMember = (db: Db, gid: number, uid: number) => db.get<MemberRow>("SELECT * FROM members WHERE group_id=? AND user_id=? AND status='active'", gid, uid);

members.put('/groups/:gid/members/:uid', async c => {
  const { user, body, db } = c.var, gid = num(c, 'gid'), uid = num(c, 'uid'), a = await access(c, gid);
  need(a.owner, 403, '只有团主可以设定权限');
  need(uid !== a.g.owner_id, 400, '团主本来就拥有全部权限');
  const m = await activeMember(db, gid, uid);
  need(m, 404, '找不到这位团员');
  need(!m.guardian_id, 400, '代管成员不能有管理权限');
  // 还没更新的旧画面不会送 can_spots，那就维持原样，不要不小心收回
  const before = { can_expenses: !!m.can_expenses, can_members: !!m.can_members, can_spots: !!m.can_spots }, after = { can_expenses: !!body.can_expenses, can_members: !!body.can_members, can_spots: body.can_spots === undefined ? before.can_spots : !!body.can_spots };
  if ((Object.keys(before) as (keyof typeof before)[]).some(k => before[k] !== after[k])) await db.batch([
    db.q('UPDATE members SET can_expenses=?,can_members=?,can_spots=? WHERE group_id=? AND user_id=?', +after.can_expenses, +after.can_members, +after.can_spots, gid, uid),
    log(db, gid, user.id, 'member.permissions', uid, { before, after })]);
  await changed(c, gid);
  return c.json({ ok: true });
});
members.delete('/groups/:gid/members/:uid', async c => {
  const { user, db, hub } = c.var, gid = num(c, 'gid'), uid = num(c, 'uid'), a = await access(c, gid), self = uid === user.id;
  need(uid !== a.g.owner_id, 400, '团主不能离开自己的团');
  const m = await activeMember(db, gid, uid);
  need(m, 404, '找不到这位团员');
  need(self || a.owner || (a.canMem && !m.can_expenses && !m.can_members && !m.can_spots), 403, '你没有权限移除这位团员');
  need(!await db.get("SELECT 1 FROM members WHERE group_id=? AND guardian_id=? AND status='active'", gid, uid), 400, self ? '你还是代管成员的监护人，请先更换监护人或移除代管成员' : '这位团员还是代管成员的监护人，请先更换监护人或移除代管成员');
  await db.batch([
    db.q('UPDATE members SET status=?,ended_at=?,can_expenses=0,can_members=0,can_spots=0 WHERE group_id=? AND user_id=?', self ? 'left' : 'removed', now(), gid, uid),
    // 被移出的人可能还留着旧链接，换个账号就能回来，所以还没停用的邀请一起停掉
    ...(self || m.guardian_id ? [] : [db.q('UPDATE invites SET revoked_at=?,revoked_by=? WHERE group_id=? AND revoked_at IS NULL', now(), user.id, gid)]),
    log(db, gid, user.id, self ? 'member.leave' : 'member.remove', uid, {})]);
  await stopPlaces(c, uid, ' AND group_id=?', gid); // 离团后团里就看不到位置
  await hub.emit([uid], { t: 'gone', id: gid });
  await judge(c, gid); // 人数变少，门槛也会变
  await changed(c, gid);
  return c.json({ ok: true });
});

// 代管成员（例如小孩）：没有账号，照常分账，由监护人结算
async function readWard(db: Db, gid: number, body: Body) {
  const name = str(body.name, 40, '名字');
  const g = await db.get<{ is_ward: number }>("SELECT u.is_ward FROM members m JOIN users u ON u.id=m.user_id WHERE m.group_id=? AND m.user_id=? AND m.status='active'", gid, Number(body.guardian_id) || 0);
  need(g && !g.is_ward, 400, '请选择一位团员当监护人');
  return { name, guardian_id: Number(body.guardian_id) };
}
members.post('/groups/:gid/wards', async c => {
  const { user, body, db } = c.var, gid = num(c, 'gid');
  need((await access(c, gid)).canMem, 403, '你没有管理组员的权限');
  await limit(c, 'ward:' + user.id, 100, 36e5);
  const w = await readWard(db, gid, body), login = 'ward:' + token(), id = wardId(login); // pass 留 '-'：永远不能登录
  const [, , , r] = await db.batch([
    db.q("INSERT INTO users(login,login_key,name,pass,created_at,is_ward) VALUES(?,?,?,'-',?,1)", login, login, w.name, now()),
    db.q('INSERT INTO members(group_id,user_id,joined_at,guardian_id,added_by) VALUES(?,?,?,?,?)', gid, id, now(), w.guardian_id, user.id),
    log(db, gid, user.id, 'member.ward_add', id, w),
    db.q<{ id: number }>('SELECT id FROM users WHERE login_key=?', login)]);
  await changed(c, gid);
  return c.json({ id: r.results[0].id });
});
members.put('/groups/:gid/wards/:uid', async c => {
  const { user, body, db } = c.var, gid = num(c, 'gid'), uid = num(c, 'uid');
  need((await access(c, gid)).canMem, 403, '你没有管理组员的权限');
  const before = await db.get<{ name: string; guardian_id: number | null }>("SELECT u.name,m.guardian_id FROM members m JOIN users u ON u.id=m.user_id WHERE m.group_id=? AND m.user_id=? AND m.status='active' AND u.is_ward=1", gid, uid);
  need(before, 404, '找不到这位代管成员');
  const after = await readWard(db, gid, body);
  if (before.name !== after.name || before.guardian_id !== after.guardian_id) await db.batch([
    db.q('UPDATE users SET name=? WHERE id=?', after.name, uid),
    db.q('UPDATE members SET guardian_id=? WHERE group_id=? AND user_id=?', after.guardian_id, gid, uid),
    log(db, gid, user.id, 'member.ward_update', uid, { before, after })]);
  await changed(c, gid);
  return c.json({ ok: true });
});

// 代管成员转成正式成员：本人已经注册并入团，把旧账的份额全部改到他名下
type Old = Pick<Expense, 'id' | 'kind' | 'amount' | 'currency' | 'payer_id' | 'split' | 'users' | 'weights'>; // 算余额只用到这几栏
members.post('/groups/:gid/wards/:uid/convert', async c => {
  const { user, body, db } = c.var, gid = num(c, 'gid'), uid = num(c, 'uid'), a = await access(c, gid), to = Number(body.to) || 0;
  need(a.canMem, 403, '你没有管理组员的权限');
  const find = (id: number, ward: number) => db.get<{ name: string; status: MemberRow['status']; guardian_id: number | null }>('SELECT u.name,m.status,m.guardian_id FROM members m JOIN users u ON u.id=m.user_id WHERE m.group_id=? AND m.user_id=? AND u.is_ward=?', gid, id, ward);
  const w = await find(uid, 1), t = await find(to, 0);
  need(w && w.status !== 'merged', 404, '找不到这位代管成员，可能已经转换过了');
  need(t?.status === 'active', 400, '请选择一位已加入这个团的正式成员');
  const list = new Map<number, Old>(); // 已经移出的代管成员也可以转，旧账一样跟着走
  for (const r of await db.all<Omit<Old, 'users' | 'weights'> & { user_id: number; weight: number }>(`SELECT e.id,e.kind,e.amount,e.currency,e.payer_id,e.split,x.user_id,x.weight FROM expenses e JOIN expense_users x ON x.expense_id=e.id
    WHERE e.group_id=? AND e.deleted_at IS NULL AND e.id IN (SELECT expense_id FROM expense_users WHERE user_id=?) ORDER BY e.id,x.user_id`, gid, uid)) {
    const e = list.get(r.id) || { ...r, users: [], weights: [] }; e.users.push(r.user_id); e.weights.push(r.weight); list.set(r.id, e);
  }
  const before = [...list.values()], after = before.map(e => handOver(e, uid, to)), ids = ints([...list.keys()]), ratio = after.filter((e, i) => e.split !== before[i].split).map(e => e.id);
  const people = [...new Set([uid, ...before.flatMap(e => [e.payer_id, ...e.users])])], amount = balances(before as Expense[], people, a.g.base, a.g.rates).list.find(b => b.user_id === uid)!.owed;
  const rows = after.flatMap(e => e.users.map((u, i) => `(${ints([e.id, u, e.weights[i]])})`)), put: Stmt[] = [];
  for (let i = 0; i < rows.length; i += 2000) put.push(db.q(`INSERT INTO expense_users(expense_id,user_id,weight) VALUES${rows.slice(i, i + 2000).join(',')}`)); // 一条指令不能太长
  await db.batch([
    ...(ids ? [db.q(`DELETE FROM expense_users WHERE expense_id IN (${ids})`), ...put, db.q(`UPDATE expenses SET version=version+1 WHERE id IN (${ids})`)] : []), // 有人正开着旧画面修改时会被要求重新打开
    ...(ratio.length ? [db.q(`UPDATE expenses SET split='ratio' WHERE id IN (${ints(ratio)})`)] : []),
    db.q("UPDATE members SET status='merged',ended_at=?,guardian_id=? WHERE group_id=? AND user_id=?", now(), to, gid, uid),
    log(db, gid, user.id, 'member.ward_convert', uid, { name: w.name, to, guardian_id: w.guardian_id, expenses: before.length, amount, currency: a.g.base })]);
  await changed(c, gid);
  const tell = [...new Set([to, w.guardian_id!])].filter(u => u !== user.id), on = new Set(await activeIds(db, gid));
  push(c, tell.filter(u => on.has(u)), (s, nick) => ({ title: a.g.name, body: s('{name} 把代管成员「{ward}」的账目转到 {to} 名下', { name: nick(user.id, user.name), ward: nick(uid, w.name), to: nick(to, t.name) }), url: `/g/${gid}/settle`, tag: `w:${gid}:${uid}` }), [user.id, uid, to]);
  return c.json({ ok: true, expenses: before.length, amount });
});

// ---------- 邀请 ----------
members.get('/groups/:gid/invites', async c => {
  const { user, db } = c.var, gid = num(c, 'gid'), a = await access(c, gid);
  need(a.canMem, 403, '你没有邀请组员的权限');
  const [list, joins, able] = lists(await db.batch([
    db.q<Invite>('SELECT * FROM invites WHERE group_id=? ORDER BY id DESC', gid),
    db.q<Invite['joins'][number] & { invite_id: number }>('SELECT invite_id,user_id,method,at FROM joins WHERE group_id=? ORDER BY id DESC', gid),
    db.q<{ user_id: number }>("SELECT user_id FROM members WHERE group_id=? AND status='active' AND (can_members=1 OR user_id=?)", gid, a.g.owner_id)]));
  const ok = new Set(able.map(r => r.user_id));
  for (const i of list) {
    i.joins = joins.filter(j => j.invite_id === i.id).map(({ invite_id, ...j }) => j);
    i.usable = !i.revoked_at && ok.has(i.creator_id);
    if (i.creator_id !== user.id) { delete i.link_token; delete i.qr_token; } // 只能分享自己的链接，邀请人才不会记错
  }
  return c.json(list);
});
members.post('/groups/:gid/invites', async c => {
  const { user, body, db } = c.var, gid = num(c, 'gid');
  need((await access(c, gid)).canMem, 403, '你没有邀请组员的权限');
  const label = str(body.label, 40, '备注', false);
  const [r] = await db.batch([
    db.q('INSERT INTO invites(group_id,creator_id,link_token,qr_token,label,created_at) VALUES(?,?,?,?,?,?)', gid, user.id, token(), token(), label, now()),
    log(db, gid, user.id, 'invite.create', newId('invites'), { label })]);
  return c.json({ id: r.meta.last_row_id });
});
members.delete('/groups/:gid/invites/:iid', async c => {
  const { user, db } = c.var, gid = num(c, 'gid'), a = await access(c, gid), i = await db.get<Invite>('SELECT * FROM invites WHERE id=? AND group_id=? AND revoked_at IS NULL', num(c, 'iid'), gid);
  need(i, 404, '找不到这个邀请');
  need(a.owner || (a.canMem && i.creator_id === user.id), 403, '只能停用自己的邀请');
  await db.batch([
    db.q('UPDATE invites SET revoked_at=?,revoked_by=? WHERE id=?', now(), user.id, i.id),
    log(db, gid, user.id, 'invite.revoke', i.id, { label: i.label, creator_id: i.creator_id })]);
  return c.json({ ok: true });
});

async function findInvite(db: Db, t: string) {
  const i = /^[\w-]+$/.test(t) && await db.get<Invite & { group_name: string; method: 'qr' | 'link'; locked_at: number | null }>('SELECT i.*,g.name group_name,g.locked_at FROM invites i JOIN trip_groups g ON g.id=i.group_id WHERE link_token=? OR qr_token=?', t, t);
  need(i && !i.revoked_at && await canInvite(db, i.group_id, i.creator_id), 404, '这个邀请已失效，请向对方要新的链接');
  i.method = i.qr_token === t ? 'qr' : 'link';
  return i;
}
// 看邀请内容不用登录
const NO_JOIN = '团主已锁团，现在不能加入';
export const openJoin = new Hono<OpenEnv>();
openJoin.get('/join/:token', async c => {
  const { user, db } = c.var, i = await findInvite(db, c.req.param('token')), ids = await activeIds(db, i.group_id), joined = !!user && ids.includes(user.id); need(joined || !i.locked_at, 403, NO_JOIN);
  return c.json({ group_id: i.group_id, group_name: i.group_name, inviter: (await userName(db, i.creator_id))!, method: i.method, members: ids.length, joined } satisfies JoinInfo);
});
members.post('/join/:token', async c => {
  const { user, db } = c.var, i = await findInvite(db, c.req.param('token')), gid = i.group_id, room = `g:${gid}`;
  const m = await db.get<MemberRow>('SELECT * FROM members WHERE group_id=? AND user_id=?', gid, user.id);
  if (m?.status === 'active') return c.json({ id: gid }); need(!i.locked_at, 403, NO_JOIN);
  need(m?.status !== 'removed' || i.created_at > m.ended_at!, 403, '你已被移出这个团，需要管理员重新产生邀请');
  const last = (await db.get<{ n: number | null }>('SELECT max(id) n FROM messages WHERE room=?', room))!.n;
  await db.batch([
    m ? db.q("UPDATE members SET status='active',ended_at=NULL,joined_at=? WHERE group_id=? AND user_id=?", now(), gid, user.id)
      : db.q('INSERT INTO members(group_id,user_id,joined_at) VALUES(?,?,?)', gid, user.id, now()),
    db.q('INSERT INTO joins(group_id,user_id,invite_id,inviter_id,method,at) VALUES(?,?,?,?,?,?)', gid, user.id, i.id, i.creator_id, i.method, now()),
    log(db, gid, user.id, 'member.join', user.id, { inviter_id: i.creator_id, method: i.method, invite_id: i.id, label: i.label }),
    ...(last ? markRead(db, room, user.id, last) : [])]);
  await changed(c, gid);
  push(c, [i.creator_id], (t, nick) => ({ title: i.group_name, body: t(i.method === 'qr' ? '{name} 通过你的 QR code 加入了' : '{name} 通过你的链接加入了', { name: nick(user.id, user.name) }), url: `/g/${gid}/members`, tag: `j:${gid}` }), [user.id]);
  return c.json({ id: gid });
});
