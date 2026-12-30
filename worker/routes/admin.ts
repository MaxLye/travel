import { Hono } from 'hono';
import { num } from '../common.ts';
import { hashPass, ints, limit, need, now, rows, tempEnd, tempPass } from '../util.ts';
import { clean, readSettings } from '../site.ts';
import { confirmPassword, twofaOn } from './security.ts';
import type { AdminLog, AdminNote, AdminPeople, AdminPerson, Change, TempPass } from '../../shared/types.ts';
import type { AppEnv, Ctx, Db } from '../types.ts';

// 站长能做的：帮忘记密码的人重设、改对外联络方式、看改动记录。看不到自己不在的团，也看不到别人的账目和聊天
// 是不是站长只能在服务器上用 scripts/admin.ts 改，网站上没有任何接口能改
export const admin = new Hono<AppEnv>();
const PEOPLE = 'FROM users WHERE is_ward=0 AND deleted_at IS NULL', SIZE = 50, like = (q: string) => '%' + q.toLowerCase().replace(/[!%_]/g, '!$&') + '%';
const allow = (c: Ctx) => need(c.var.user.admin, 404, '找不到'); // 不是站长的，当作没有这个网址
const slow = (c: Ctx) => limit(c, 'admin:' + c.var.user.id, 300, 6e5);
// 改动记录，跟改动放在同一批次，才不会改了却没记到
const note = (db: Db, uid: number, data: Change) => db.q('INSERT INTO admin_log(user_id,data,at) VALUES(?,?,?)', uid, JSON.stringify(data), now());

admin.get('/admin/people', async c => {
  allow(c); const { db } = c.var, q = (c.req.query('q') || '').trim().slice(0, 100), before = Number(c.req.query('before')) || 0;
  // 代管成员的 login 是系统给的乱码，不能拿来找
  const cond = [q && "(lower(name) LIKE ? ESCAPE '!' OR lower(login) LIKE ? ESCAPE '!')", before && 'id<?'].filter(Boolean).map(x => ' AND ' + x).join('');
  const [list, [n]] = rows(await db.batch([
    db.q<Omit<AdminPerson, 'admin'> & { admin: number }>(`SELECT id,name,login,admin ${PEOPLE}${cond} ORDER BY id DESC LIMIT ${SIZE + 1}`, ...(q ? [like(q), like(q)] : []), ...(before ? [before] : [])),
    db.q<{ total: number }>(`SELECT count(*) total ${PEOPLE}`)]));
  return c.json({ people: list.slice(0, SIZE).map(p => ({ ...p, admin: !!p.admin })), more: list.length > SIZE, total: Number(n!.total) } satisfies AdminPeople);
});
// 有人忘记密码：换成临时密码，只在这次回应里看得到；原本的马上失效，所有装置都登出。两步验证和 passkey 不动
admin.post('/admin/people/:uid/password', async c => {
  allow(c); const { db, user, hub } = c.var, uid = num(c, 'uid'); await slow(c);
  const u = await db.get<{ login: string; admin: number }>(`SELECT login,admin ${PEOPLE} AND id=?`, uid); need(u, 404, '找不到这个人'); need(!u.admin, 400, '站长的密码要自己改：我的资料 → 修改密码');
  await confirmPassword(c); const pass = tempPass(), hash = await hashPass(pass);
  await db.batch([db.q('UPDATE users SET pass=?,pass_temp=? WHERE id=?', hash, tempEnd(), uid), ...['sessions', 'auth_steps', 'push_subs'].map(t => db.q(`DELETE FROM ${t} WHERE user_id=?`, uid)), note(db, user.id, { act: 'pass', uid })]);
  await hub.dropOthers(uid, null); return c.json({ login: u.login, password: pass, twofa: !!await twofaOn(db, uid) } satisfies TempPass);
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
