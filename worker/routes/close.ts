// Users deleting their own account, in two requests: confirm the password (and the code if two-step verification is on) to get a step that is valid for five minutes, then type the username again to really delete it
import { Hono } from 'hono';
import { ints, loginKey, need, now, str, token } from '../util.ts';
import { changed, log } from '../common.ts';
import { leaveCircles } from '../circles.ts';
import { userColumns } from '../extend.ts';
import { purge } from '../expire.ts';
import { push } from '../push.ts';
import { clearSid } from '../session.ts';
import { dropAvatar } from './avatar.ts';
import { judge } from './people.ts';
import { confirmCode, confirmPassword, newStep, readStep, useStep } from './security.ts';
import type { AppEnv, Ctx } from '../types.ts';

export const close = new Hono<AppEnv>();
// Checks whether it can be deleted now and returns what happens to each trip: to is the new owner, alone means nobody else is left
interface Plan { id: number; name: string; owner_id: number; to?: number | null; alone?: boolean; wards?: number[] }
async function plan(c: Ctx): Promise<Plan[]> {
  const { db, user, body } = c.var, me = user.id, owners = (body.owners && typeof body.owners === 'object' ? body.owners : {}) as Record<string, unknown>;
  const groups = await db.all<Plan>("SELECT g.id,g.name,g.owner_id FROM members m JOIN trip_groups g ON g.id=m.group_id WHERE m.user_id=? AND m.status='active' ORDER BY g.id", me);
  const mates = groups.length ? await db.all<{ group_id: number; user_id: number; guardian_id: number | null; is_ward: number }>(`SELECT m.group_id,m.user_id,m.guardian_id,u.is_ward FROM members m JOIN users u ON u.id=m.user_id WHERE m.status='active' AND m.user_id<>? AND m.group_id IN (${ints(groups.map(g => g.id))})`, me) : [];
  return groups.map(g => {
    const all = mates.filter(m => m.group_id === g.id), people = all.filter(m => !m.is_ward).map(m => m.user_id), args = { group: g.name };
    if (!people.length) return { ...g, alone: true, wards: all.map(m => m.user_id) };
    need(!all.some(m => m.guardian_id === me), 400, 'You’re still the guardian of a managed member in “{group}”. Change the guardian or remove them first.', args);
    const to = g.owner_id === me ? Number(Object.hasOwn(owners, g.id) && owners[g.id]) : null;
    need(to === null || people.includes(to), 400, 'Please choose a new owner for “{group}” first.', args);
    return { ...g, to };
  });
}
close.post('/me/delete/check', async c => {
  await confirmPassword(c); await plan(c); await confirmCode(c);
  return c.json({ step: await newStep(c.var.db, 'delete', c.var.user.id) });
});
close.post('/me/delete', async c => {
  const { db, user, body, hub } = c.var, me = user.id, s = await readStep(db, 'delete', body.step), at = now(), gone = 'deleted:' + token();
  need(s.user_id === me, 400, 'That took too long. Please start again.');
  need(loginKey(str(body.login, 100, 'Username')) === loginKey(user.login), 400, 'That username doesn’t match. Please check it.');
  const groups = await plan(c), face = (await db.get<{ avatar: string | null }>('SELECT avatar FROM users WHERE id=?', me))!.avatar, away = await leaveCircles(c, me); await useStep(db, s);
  await db.batch([...away.q,
    ...groups.flatMap(g => [
      ...(g.to ? [db.q('UPDATE trip_groups SET owner_id=? WHERE id=?', g.to, g.id), log(db, g.id, me, 'group.owner', g.id, { from: me, to: g.to })] : []),
      ...(g.alone ? [...purge(db, 'g:' + g.id, at, true), db.q('DELETE FROM plans WHERE group_id=?', g.id), db.q('DELETE FROM spots WHERE group_id=?', g.id), db.q("UPDATE trip_groups SET about='' WHERE id=?", g.id), db.q("UPDATE members SET status='removed',ended_at=? WHERE group_id=? AND status='active' AND user_id<>?", at, g.id, me)] : []),
      log(db, g.id, me, 'member.leave', me, { deleted: true })]),
    db.q("UPDATE members SET status='left',ended_at=?,can_expenses=0,can_members=0,can_spots=0 WHERE user_id=? AND status='active'", at, me),
    db.q('UPDATE invites SET revoked_at=?,revoked_by=? WHERE creator_id=? AND revoked_at IS NULL', at, me, me),
    ...['contacts', 'push_subs', 'twofa', 'recovery_codes', 'passkeys', 'auth_steps', 'aliases', 'room_reads', 'places', 'sessions'].map(t => db.q(`DELETE FROM ${t} WHERE user_id=?`, me)),
    // The name stays so other people's expenses still make sense; the username changes, so anyone can register it again without any link to this account
    db.q(`UPDATE users SET login=?,login_key=?,pass='-',theme=NULL,lang=NULL,clock=NULL,map=NULL,map_look=NULL,avatar=NULL,admin=0,${Object.keys(userColumns()).map(k => k + '=NULL,').join('')}deleted_at=? WHERE id=?`, gone, gone, at, me)]);
  await dropAvatar(c, face);
  clearSid(c); await hub.dropOthers(me, null); await away.told(); // Close the live connections of every device
  for (const g of groups) if (!g.alone) {
    await judge(c, g.id); await changed(c, g.id);
    if (g.to) push(c, [g.to], (t, nick) => ({ title: g.name, body: t('{name} deleted their account and made you the owner', { name: nick(me, user.name) }), url: `/g/${g.id}/members`, tag: 'owner:' + g.id }), [me]);
  }
  return c.json({ ok: true });
});
