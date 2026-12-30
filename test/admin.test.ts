// 站长能做的：看名单、帮人重设密码、改对外联络方式、看改动记录；站长身分只能在服务器上改
import test from 'node:test';
import assert from 'node:assert/strict';
import type { AdminPeople } from '../shared/types.ts';
import { codeAt, stepOf } from '../worker/totp.ts';
import { makeDb } from '../worker/util.ts';
import { start, type Call, type Res } from './backend.ts';

const kind = process.env.BACKEND || 'd1'; if (process.env.DB_CONFIG_ADMIN) process.env.DB_CONFIG = process.env.DB_CONFIG_ADMIN;
const back = await start(kind, kind === 'd1' ? 3967 : 3966), B = back.url; test.after(() => back.stop());
const db = makeDb(back.db);
class U {
  declare id: number; declare c?: string;
  async call(m: string, u: string, body?: object | null, h: Record<string, string> = {}): Promise<Res> { const r = await fetch(B + '/api' + u, { method: m, headers: { cookie: this.c || '', 'x-lang': 'zh-cn', ...h }, body: body && JSON.stringify(body) }), sc = r.headers.get('set-cookie'); if (sc) this.c = sc.split(';')[0]; return { s: r.status, j: await r.json().catch(() => null) }; }
  async ok(...a: Call): Promise<any> { const r = await this.call(...a); assert.equal(r.s, 200, JSON.stringify([a.slice(0, 2), r.s, r.j])); return r.j; }
  async no(code: number, ...a: Call): Promise<void> { const r = await this.call(...a); assert.equal(r.s, code, JSON.stringify([a.slice(0, 2), r.s, r.j])); }
}
const P = 'tabi-kaki-1', mk = async (login: string, name: string) => { const u = new U(); await u.ok('POST', '/register', { login, name, password: P }); u.id = (await u.ok('GET', '/me')).user.id; return u; };
const boss = await mk('ad-boss', '站长'), a = await mk('ad-amy', 'Amy'), b = await mk('ad-ben', '阿明_100%');
const list = (u: U, q = ''): Promise<AdminPeople> => u.ok('GET', '/admin/people' + q), names = (l: AdminPeople) => l.people.map(p => p.name), admin = (u: U, on: number) => db.run('UPDATE users SET admin=? WHERE id=?', on, u.id);
const PAGES: Call[] = [['GET', '/admin/people'], ['GET', '/admin/site'], ['PUT', '/admin/site', { contact: 'x' }], ['GET', '/admin/log'], ['POST', '/admin/people/1/password', { password: P }]];

test('不是站长：什么都看不到、不能改，也不能把自己变成站长', async () => {
  for (const p of PAGES) { for (const u of [boss, a]) await u.no(404, ...p); await new U().no(401, ...p); }
  await a.ok('PUT', '/me', { name: 'Amy', contacts: [], admin: 1, user: { admin: true } }); assert.equal((await a.ok('GET', '/me')).user.admin, false);
  await new U().ok('POST', '/register', { login: 'ad-sly', name: 'Sly', password: P, admin: 1 }); assert.deepEqual(await back.rows('SELECT id FROM users WHERE admin<>0'), []);
});
let G = 0;
test('站长：名单、搜寻、代管成员与已删除的不列', async () => {
  await admin(boss, 1); assert.equal((await boss.ok('GET', '/me')).user.admin, true);
  G = (await a.ok('POST', '/groups', { name: '合艾', base: 'MYR', rates: {}, end_date: '2026-12-31' })).id; await a.ok('POST', `/groups/${G}/wards`, { name: '小宝', guardian_id: a.id });
  const l = await list(boss); assert.deepEqual([names(l), l.total, l.more], [['Sly', '阿明_100%', 'Amy', '站长'], 4, false]); assert.deepEqual(Object.keys(l.people[0]!).sort(), ['admin', 'id', 'login', 'name'], '不该多给资料'); assert.equal(l.people[3]!.admin, true);
  assert.deepEqual(names(await list(boss, '?q=AMY')), ['Amy']); assert.deepEqual(names(await list(boss, '?q=ad-b')), ['阿明_100%', '站长']); assert.deepEqual(names(await list(boss, '?q=' + encodeURIComponent('_100%'))), ['阿明_100%']); assert.deepEqual(names(await list(boss, '?q=' + encodeURIComponent('%'))), ['阿明_100%']); assert.deepEqual(names(await list(boss, '?q=' + encodeURIComponent("' OR 1=1--"))), []);
  assert.deepEqual(names(await list(boss, '?before=' + b.id)), ['Amy', '站长']);
});
test('站长也看不到自己不在的团，网站上没有这样的功能', async () => {
  for (const u of [`/groups/${G}`, `/rooms/${encodeURIComponent('g:' + G)}/messages`, `/rooms/${encodeURIComponent('g:' + G)}/photos`, `/groups/${G}/places`, '/admin/groups', '/admin/orders', '/admin/staff']) await boss.no(404, 'GET', u);
  assert.deepEqual((await boss.ok('GET', '/me')).groups, []);
});
test('对外联络方式：谁都看得到，只有站长能改；每次改动都有记录', async () => {
  const contact = ' 客服 <hi@example.com> "引号" ', is = contact.trim(); assert.equal((await boss.ok('GET', '/admin/site')).contact, ''); await boss.ok('PUT', '/admin/site', { contact }); await boss.ok('PUT', '/admin/site', { contact }); // 没有变的不记
  assert.equal((await new U().ok('GET', '/site')).contact, is); for (const x of [5, null, undefined, 'x'.repeat(201)]) await boss.no(400, 'PUT', '/admin/site', { contact: x });
  await boss.ok('PUT', '/admin/site', { contact: '' }); const l = await boss.ok('GET', '/admin/log'); assert.deepEqual(l.items.map((i: { data: object }) => i.data), [{ act: 'contact', was: is, is: '' }, { act: 'contact', was: '', is }]); assert.equal(l.more, false);
});
test('拿掉站长身分马上失效', async () => { await admin(boss, 0); for (const p of PAGES) await boss.no(404, ...p); });
// ---------- 重设密码 ----------
const again = (uid: number, password: unknown = P): Call => ['POST', `/admin/people/${uid}/password`, { password }], login = (l: string, password: string) => ['POST', '/login', { login: l, password }] as Call, hash = async (u: U) => (await db.get<{ pass: string }>('SELECT pass FROM users WHERE id=?', u.id))!.pass, NEW = 'teh-tarik-9-kaw', TEMP = /^[a-hjkmnp-z2-9]{4}(-[a-hjkmnp-z2-9]{4}){2}$/;
test('重设密码：只有站长能做，要先输入自己的密码；站长自己的不能这样改', async () => {
  const c = await mk('rs-cat', '阿猫'), was = await hash(c), w = (await db.get<{ id: number }>('SELECT id FROM users WHERE is_ward=1'))!.id; await db.run('UPDATE users SET admin=0 WHERE id=?', boss.id);
  await new U().no(401, ...again(c.id)); for (const u of [boss, a, c]) await u.no(404, ...again(c.id)); await db.run('UPDATE users SET admin=1 WHERE id=?', boss.id);
  for (const x of ['', 'wrong-pass-1', null, 5, undefined]) await boss.no(403, 'POST', `/admin/people/${c.id}/password`, { password: x });
  await boss.no(400, ...again(boss.id)); for (const id of [w, 99999]) await boss.no(404, ...again(id)); assert.equal(await hash(c), was); await c.ok('GET', '/me'); assert.equal((await boss.ok('GET', '/admin/log')).items.filter((i: { data: { act: string } }) => i.data.act === 'pass').length, 0);
});
test('重设密码：旧的马上失效、全部登出；临时密码登录后要先设新的', async () => {
  const c = await mk('rs-dan', '阿丹'), old = new U(); await old.ok(...login('rs-dan', P)); await db.run("INSERT INTO push_subs(endpoint,user_id,p256dh,auth,at) VALUES('https://x/rs',?,'p','a',1)", c.id);
  const r = await boss.ok(...again(c.id)); assert.match(r.password, TEMP); assert.deepEqual([r.login, r.twofa], ['rs-dan', false]);
  for (const u of [c, old]) await u.no(401, 'GET', '/me'); assert.deepEqual(await back.rows('SELECT user_id FROM push_subs WHERE user_id=' + c.id), []); const u = new U(); await u.no(401, ...login('rs-dan', P));
  const l = await u.ok(...login('RS-Dan', r.password)); assert.deepEqual([l.renew, typeof l.step, l.ok], [true, 'string', undefined]); assert.equal(u.c, undefined, '还没设新密码就登录了'); await u.no(401, 'GET', '/me');
  for (const [step, password] of [['x', NEW], [undefined, NEW], [l.step, 'short'], [l.step, 'password123'], [l.step, r.password], [l.step, null]]) await u.no(400, 'POST', '/login/renew', { step, password }); await u.no(400, 'POST', '/login/2fa', { step: l.step, code: '123456' }); assert.equal(u.c, undefined);
  await u.ok('POST', '/login/renew', { step: l.step, password: NEW }); assert.equal((await u.ok('GET', '/me')).user.id, c.id); await new U().no(400, 'POST', '/login/renew', { step: l.step, password: NEW + '1' }); // 只能用一次
  await new U().no(401, ...login('rs-dan', r.password)); assert.deepEqual(await new U().ok(...login('rs-dan', NEW)), { ok: true }); await u.ok('PUT', '/me/password', { old: NEW, password: P }); assert.deepEqual(await new U().ok(...login('rs-dan', P)), { ok: true });
  const log = await boss.ok('GET', '/admin/log'); assert.deepEqual([log.items[0].data, log.items[0].who, log.items[0].user_id], [{ act: 'pass', uid: c.id }, '阿丹', boss.id]); assert.ok(!JSON.stringify(log).includes(r.password)); assert.ok(!JSON.stringify(await back.rows('SELECT * FROM users')).includes(r.password), '临时密码不能照原文存');
});
test('重设密码：再设一次，前一组就没用；做到一半的也作废；过期了要重来', async () => {
  const c = await mk('rs-eve', '小伊'), one = await boss.ok(...again(c.id)), half = await new U().ok(...login('rs-eve', one.password)), two = await boss.ok(...again(c.id)); assert.notEqual(one.password, two.password);
  await new U().no(400, 'POST', '/login/renew', { step: half.step, password: NEW }); await new U().no(401, ...login('rs-eve', one.password)); const l = await new U().ok(...login('rs-eve', two.password)); assert.ok(l.renew);
  const end = (await db.get<{ pass_temp: number }>('SELECT pass_temp FROM users WHERE id=?', c.id))!.pass_temp - Date.now(); assert.ok(end > 2.9 * 864e5 && end <= 3 * 864e5);
  await db.run('UPDATE users SET pass_temp=? WHERE id=?', Date.now() - 1, c.id); await new U().no(403, ...login('rs-eve', two.password)); await new U().no(401, ...login('rs-eve', P)); const three = await boss.ok(...again(c.id)); assert.ok((await new U().ok(...login('rs-eve', three.password))).renew);
});
test('重设密码：有开两步验证的，还是要验证码', async () => {
  const c = await mk('rs-fay', '阿菲'), { secret } = await c.ok('POST', '/me/2fa/setup', { password: P }), t = stepOf(Date.now()); await c.ok('POST', '/me/2fa/enable', { code: codeAt(secret, t - 1) }); const r = await boss.ok(...again(c.id)); assert.equal(r.twofa, true);
  const u = new U(), l = await u.ok(...login('rs-fay', r.password)); assert.deepEqual([l.twofa, l.renew], [true, undefined]); await u.no(400, 'POST', '/login/renew', { step: l.step, password: NEW }); // 不能跳过验证码
  const n = await u.ok('POST', '/login/2fa', { step: l.step, code: codeAt(secret, t) }); assert.equal(n.renew, true); await u.no(401, 'GET', '/me'); await u.ok('POST', '/login/renew', { step: n.step, password: NEW }); assert.equal((await u.ok('GET', '/me/security')).twofa, true); assert.ok((await new U().ok(...login('rs-fay', NEW))).twofa);
});
