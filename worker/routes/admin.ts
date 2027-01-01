import { Hono } from 'hono';
import { num } from '../common.ts';
import { has, hashPass, ints, limit, need, now, rows, tempEnd, tempPass } from '../util.ts';
import { clean, readSettings } from '../site.ts';
import { confirmPassword, twofaOn } from './security.ts';
import type { AdminLog, AdminNote, AdminPeople, AdminPerson, Change, TempPass } from '../../shared/types.ts';
import type { AppEnv, Ctx, Db } from '../types.ts';

// What a site admin can do: reset forgotten passwords, change the contact details, read the admin history. They cannot see trips they are not in, or other people's expenses and chats
// Who is a site admin can only be changed on the server with scripts/admin.ts; nothing on the website can do it
export const admin = new Hono<AppEnv>();
const PEOPLE = 'FROM users WHERE is_ward=0 AND deleted_at IS NULL', SIZE = 50;
const allow = (c: Ctx) => need(c.var.user.admin, 404, 'Not found.'); // For anyone else this address does not exist
const slow = (c: Ctx) => limit(c, 'admin:' + c.var.user.id, 300, 6e5);
// The history entry goes into the same batch as the change, so nothing can change without a record
export const note = (db: Db, uid: number, data: Change) => db.q('INSERT INTO admin_log(user_id,data,at) VALUES(?,?,?)', uid, JSON.stringify(data), now());

admin.get('/admin/people', async c => {
  allow(c); const { db } = c.var, q = (c.req.query('q') || '').trim().slice(0, 100).toLowerCase(), before = Number(c.req.query('before')) || 0;
  // The login of a managed member is random text from the system and must not be searchable
  const cond = [q && `(${has('name')} OR ${has('login')})`, before && 'id<?'].filter(Boolean).map(x => ' AND ' + x).join('');
  const [list, [n]] = rows(await db.batch([
    db.q<Omit<AdminPerson, 'admin'> & { admin: number }>(`SELECT id,name,login,admin ${PEOPLE}${cond} ORDER BY id DESC LIMIT ${SIZE + 1}`, ...(q ? [q, q] : []), ...(before ? [before] : [])),
    db.q<{ total: number }>(`SELECT count(*) total ${PEOPLE}`)]));
  return c.json({ people: list.slice(0, SIZE).map(p => ({ ...p, admin: !!p.admin })), more: list.length > SIZE, total: Number(n!.total) } satisfies AdminPeople);
});
// Forgotten password: replace it with a temporary one that is only visible in this response. The old one stops working right away and every device is signed out
// Two-step verification and passkeys stay, unless clear is true: for someone who lost their authenticator app and backup codes, or whose phone was stolen
admin.post('/admin/people/:uid/password', async c => {
  allow(c); const { db, user, hub, body } = c.var, uid = num(c, 'uid'), clear = body.clear === true; await slow(c);
  const u = await db.get<{ login: string; admin: number }>(`SELECT login,admin ${PEOPLE} AND id=?`, uid); need(u, 404, 'Person not found'); need(!u.admin, 400, 'Site admins change their own password: My profile → Change password');
  await confirmPassword(c); const pass = tempPass(), hash = await hashPass(pass);
  await db.batch([db.q('UPDATE users SET pass=?,pass_temp=? WHERE id=?', hash, tempEnd(), uid), ...['sessions', 'auth_steps', 'push_subs', ...(clear ? ['twofa', 'recovery_codes', 'passkeys'] : [])].map(t => db.q(`DELETE FROM ${t} WHERE user_id=?`, uid)), note(db, user.id, { act: 'pass', uid, ...(clear && { clear }) })]);
  await hub.dropOthers(uid, null); if (clear) for (const k of ['mfa:', 'mfa-day:']) await hub.clearLimit(k + uid); // Or wrong codes from before would still block the two-step verification they set up next
  return c.json({ login: u.login, password: pass, twofa: !!await twofaOn(db, uid), cleared: clear } satisfies TempPass);
});
admin.get('/admin/site', async c => { allow(c); return c.json(await readSettings(c.var.db)); });
admin.put('/admin/site', async c => {
  allow(c); const { db, body, user } = c.var, s = clean(body), old = await readSettings(db); await slow(c);
  if (s.contact !== old.contact) await db.batch([db.q("DELETE FROM settings WHERE k='contact'"), db.q("INSERT INTO settings(k,v) VALUES('contact',?)", JSON.stringify(s.contact)), note(db, user.id, { act: 'contact', was: old.contact, is: s.contact })]);
  return c.json({ ok: true });
});
admin.get('/admin/log', async c => {
  allow(c); const { db } = c.var, before = Number(c.req.query('before')) || 0;
  const list = await db.all<Omit<AdminNote, 'data' | 'who'> & { data: string }>(`SELECT l.id,l.user_id,u.name,l.at,l.data FROM admin_log l JOIN users u ON u.id=l.user_id${before ? ' WHERE l.id<?' : ''} ORDER BY l.id DESC LIMIT ${SIZE + 1}`, ...(before ? [before] : []));
  const items: AdminNote[] = list.slice(0, SIZE).map(r => ({ ...r, data: JSON.parse(r.data) as Change })), ids = [...new Set(items.flatMap(i => 'uid' in i.data ? [i.data.uid] : []))];
  const names = new Map(ids.length ? (await db.all<{ id: number; name: string }>(`SELECT id,name FROM users WHERE id IN (${ints(ids)})`)).map(u => [u.id, u.name]) : []);
  return c.json({ items: items.map(i => 'uid' in i.data ? { ...i, who: names.get(i.data.uid) || '' } : i), more: list.length > SIZE } satisfies AdminLog);
});
