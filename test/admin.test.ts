// What a site admin can do: see the list, reset passwords, change the contact details, read the history. Who is one can only be changed on the server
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
  async call(m: string, u: string, body?: object | null, h: Record<string, string> = {}): Promise<Res> { const r = await fetch(B + '/api' + u, { method: m, headers: { cookie: this.c || '', ...h }, body: body && JSON.stringify(body) }), sc = r.headers.get('set-cookie'); if (sc) this.c = sc.split(';')[0]; return { s: r.status, j: await r.json().catch(() => null) }; }
  async ok(...a: Call): Promise<any> { const r = await this.call(...a); assert.equal(r.s, 200, JSON.stringify([a.slice(0, 2), r.s, r.j])); return r.j; }
  async no(code: number, ...a: Call): Promise<void> { const r = await this.call(...a); assert.equal(r.s, code, JSON.stringify([a.slice(0, 2), r.s, r.j])); }
}
const P = 'tabi-kaki-1', mk = async (login: string, name: string) => { const u = new U(); await u.ok('POST', '/register', { login, name, password: P }); u.id = (await u.ok('GET', '/me')).user.id; return u; };
const boss = await mk('ad-boss', 'Site admin'), a = await mk('ad-amy', 'Amy'), b = await mk('ad-ben', 'Amin_100%');
const list = (u: U, q = ''): Promise<AdminPeople> => u.ok('GET', '/admin/people' + q), names = (l: AdminPeople) => l.people.map(p => p.name), admin = (u: U, on: number) => db.run('UPDATE users SET admin=? WHERE id=?', on, u.id);
const PAGES: Call[] = [['GET', '/admin/people'], ['GET', '/admin/site'], ['PUT', '/admin/site', { contact: 'x' }], ['GET', '/admin/log'], ['POST', '/admin/people/1/password', { password: P }]];

test('not a site admin: sees nothing, changes nothing and cannot become one', async () => {
  for (const p of PAGES) { for (const u of [boss, a]) await u.no(404, ...p); await new U().no(401, ...p); }
  await a.ok('PUT', '/me', { name: 'Amy', contacts: [], admin: 1, user: { admin: true } }); assert.equal((await a.ok('GET', '/me')).user.admin, false);
  await new U().ok('POST', '/register', { login: 'ad-sly', name: 'Sly', password: P, admin: 1 }); assert.deepEqual(await back.rows('SELECT id FROM users WHERE admin<>0'), []);
});
let G = 0;
test('site admin: list and search, without managed members and deleted accounts', async () => {
  await admin(boss, 1); assert.equal((await boss.ok('GET', '/me')).user.admin, true);
  G = (await a.ok('POST', '/groups', { name: 'Hat Yai', base: 'MYR', rates: {}, end_date: '2026-12-31' })).id; await a.ok('POST', `/groups/${G}/wards`, { name: 'Little one', guardian_id: a.id });
  const l = await list(boss); assert.deepEqual([names(l), l.total, l.more], [['Sly', 'Amin_100%', 'Amy', 'Site admin'], 4, false]); assert.deepEqual(Object.keys(l.people[0]!).sort(), ['admin', 'id', 'login', 'name'], 'too much data was sent'); assert.equal(l.people[3]!.admin, true);
  assert.deepEqual(names(await list(boss, '?q=AMY')), ['Amy']); assert.deepEqual(names(await list(boss, '?q=ad-b')), ['Amin_100%', 'Site admin']); assert.deepEqual(names(await list(boss, '?q=' + encodeURIComponent('_100%'))), ['Amin_100%']); assert.deepEqual(names(await list(boss, '?q=' + encodeURIComponent('%'))), ['Amin_100%']); assert.deepEqual(names(await list(boss, '?q=' + encodeURIComponent("' OR 1=1--"))), []); assert.deepEqual(names(await list(boss, '?q=' + encodeURIComponent('清迈四天三夜的朋友们'.repeat(10)))), []);
  assert.deepEqual(names(await list(boss, '?before=' + b.id)), ['Amy', 'Site admin']);
});
test('site admins cannot see trips they are not in either; the website has nothing like that', async () => {
  for (const u of [`/groups/${G}`, `/rooms/${encodeURIComponent('g:' + G)}/messages`, `/rooms/${encodeURIComponent('g:' + G)}/photos`, `/groups/${G}/places`, '/admin/groups', '/admin/orders', '/admin/staff']) await boss.no(404, 'GET', u);
  assert.deepEqual((await boss.ok('GET', '/me')).groups, []);
});
test('contact details: everyone can see them, only site admins can change them, and every change is recorded', async () => {
  const contact = ' Help desk <hi@example.com> "quotes" ', is = contact.trim(); assert.equal((await boss.ok('GET', '/admin/site')).contact, ''); await boss.ok('PUT', '/admin/site', { contact }); await boss.ok('PUT', '/admin/site', { contact }); // Nothing changed, so nothing is recorded
  assert.equal((await new U().ok('GET', '/site')).contact, is); for (const x of [5, null, undefined, 'x'.repeat(201)]) await boss.no(400, 'PUT', '/admin/site', { contact: x });
  await boss.ok('PUT', '/admin/site', { contact: '' }); const l = await boss.ok('GET', '/admin/log'); assert.deepEqual(l.items.map((i: { data: object }) => i.data), [{ act: 'contact', was: is, is: '' }, { act: 'contact', was: '', is }]); assert.equal(l.more, false);
});
test('removing a site admin works right away', async () => { await admin(boss, 0); for (const p of PAGES) await boss.no(404, ...p); });
// ---------- Resetting passwords ----------
const again = (uid: number, password: unknown = P): Call => ['POST', `/admin/people/${uid}/password`, { password }], login = (l: string, password: string) => ['POST', '/login', { login: l, password }] as Call, hash = async (u: U) => (await db.get<{ pass: string }>('SELECT pass FROM users WHERE id=?', u.id))!.pass, NEW = 'teh-tarik-9-kaw', TEMP = /^[a-hjkmnp-z2-9]{4}(-[a-hjkmnp-z2-9]{4}){2}$/;
test('resetting a password: only site admins, with their own password first, and not for themselves', async () => {
  const c = await mk('rs-cat', 'Kitty'), was = await hash(c), w = (await db.get<{ id: number }>('SELECT id FROM users WHERE is_ward=1'))!.id; await db.run('UPDATE users SET admin=0 WHERE id=?', boss.id);
  await new U().no(401, ...again(c.id)); for (const u of [boss, a, c]) await u.no(404, ...again(c.id)); await db.run('UPDATE users SET admin=1 WHERE id=?', boss.id);
  for (const x of ['', 'wrong-pass-1', null, 5, undefined]) await boss.no(403, 'POST', `/admin/people/${c.id}/password`, { password: x });
  await boss.no(400, ...again(boss.id)); for (const id of [w, 99999]) await boss.no(404, ...again(id)); assert.equal(await hash(c), was); await c.ok('GET', '/me'); assert.equal((await boss.ok('GET', '/admin/log')).items.filter((i: { data: { act: string } }) => i.data.act === 'pass').length, 0);
});
test('resetting a password: the old one stops working, everyone is signed out, and a new one must be set after signing in', async () => {
  const c = await mk('rs-dan', 'Danny'), old = new U(); await old.ok(...login('rs-dan', P)); await db.run("INSERT INTO push_subs(endpoint,user_id,p256dh,auth,at) VALUES('https://x/rs',?,'p','a',1)", c.id);
  const r = await boss.ok(...again(c.id)); assert.match(r.password, TEMP); assert.deepEqual([r.login, r.twofa], ['rs-dan', false]);
  for (const u of [c, old]) await u.no(401, 'GET', '/me'); assert.deepEqual(await back.rows('SELECT user_id FROM push_subs WHERE user_id=' + c.id), []); const u = new U(); await u.no(401, ...login('rs-dan', P));
  const l = await u.ok(...login('RS-Dan', r.password)); assert.deepEqual([l.renew, typeof l.step, l.ok], [true, 'string', undefined]); assert.equal(u.c, undefined, 'signed in without setting a new password'); await u.no(401, 'GET', '/me');
  for (const [step, password] of [['x', NEW], [undefined, NEW], [l.step, 'short'], [l.step, 'password123'], [l.step, r.password], [l.step, null]]) await u.no(400, 'POST', '/login/renew', { step, password }); await u.no(400, 'POST', '/login/2fa', { step: l.step, code: '123456' }); assert.equal(u.c, undefined);
  await u.ok('POST', '/login/renew', { step: l.step, password: NEW }); assert.equal((await u.ok('GET', '/me')).user.id, c.id); await new U().no(400, 'POST', '/login/renew', { step: l.step, password: NEW + '1' }); // Works only once
  await new U().no(401, ...login('rs-dan', r.password)); assert.deepEqual(await new U().ok(...login('rs-dan', NEW)), { ok: true }); await u.ok('PUT', '/me/password', { old: NEW, password: P }); assert.deepEqual(await new U().ok(...login('rs-dan', P)), { ok: true });
  const log = await boss.ok('GET', '/admin/log'); assert.deepEqual([log.items[0].data, log.items[0].who, log.items[0].user_id], [{ act: 'pass', uid: c.id }, 'Danny', boss.id]); assert.ok(!JSON.stringify(log).includes(r.password)); assert.ok(!JSON.stringify(await back.rows('SELECT * FROM users')).includes(r.password), 'the temporary password must not be stored as it is');
});
test('resetting a password: doing it again cancels the previous one and any unfinished sign-in; after it expires, start over', async () => {
  const c = await mk('rs-eve', 'Yvonne'), one = await boss.ok(...again(c.id)), half = await new U().ok(...login('rs-eve', one.password)), two = await boss.ok(...again(c.id)); assert.notEqual(one.password, two.password);
  await new U().no(400, 'POST', '/login/renew', { step: half.step, password: NEW }); await new U().no(401, ...login('rs-eve', one.password)); const l = await new U().ok(...login('rs-eve', two.password)); assert.ok(l.renew);
  const end = (await db.get<{ pass_temp: number }>('SELECT pass_temp FROM users WHERE id=?', c.id))!.pass_temp - Date.now(); assert.ok(end > 2.9 * 864e5 && end <= 3 * 864e5);
  await db.run('UPDATE users SET pass_temp=? WHERE id=?', Date.now() - 1, c.id); await new U().no(403, ...login('rs-eve', two.password)); await new U().no(401, ...login('rs-eve', P)); const three = await boss.ok(...again(c.id)); assert.ok((await new U().ok(...login('rs-eve', three.password))).renew);
});
test('resetting a password: with two-step verification on, a code is still needed', async () => {
  const c = await mk('rs-fay', 'Faye'), { secret } = await c.ok('POST', '/me/2fa/setup', { password: P }), t = stepOf(Date.now()); await c.ok('POST', '/me/2fa/enable', { code: codeAt(secret, t - 1) }); const r = await boss.ok(...again(c.id)); assert.equal(r.twofa, true);
  const u = new U(), l = await u.ok(...login('rs-fay', r.password)); assert.deepEqual([l.twofa, l.renew], [true, undefined]); await u.no(400, 'POST', '/login/renew', { step: l.step, password: NEW }); // The code cannot be skipped
  const n = await u.ok('POST', '/login/2fa', { step: l.step, code: codeAt(secret, t) }); assert.equal(n.renew, true); await u.no(401, 'GET', '/me'); await u.ok('POST', '/login/renew', { step: n.step, password: NEW }); assert.equal((await u.ok('GET', '/me/security')).twofa, true); assert.ok((await new U().ok(...login('rs-fay', NEW))).twofa);
});
test('resetting a password: two-step verification and passkeys are only removed when asked, and only for that person', async () => {
  const on = async (u: U) => { const { secret } = await u.ok('POST', '/me/2fa/setup', { password: P }); await u.ok('POST', '/me/2fa/enable', { code: codeAt(secret, stepOf(Date.now())) }); await db.run("INSERT INTO passkeys(id,user_id,public_key,counter,transports,name,created_at) VALUES(?,?,'p',0,'','Phone',1)", 'k' + u.id, u.id); };
  const left = async (u: U) => { const o: number[] = []; for (const t of ['twofa', 'recovery_codes', 'passkeys']) o.push((await back.rows(`SELECT user_id FROM ${t} WHERE user_id=${u.id}`)).length); return o; }, ask = (u: U, clear: unknown, password = P) => ['POST', `/admin/people/${u.id}/password`, { password, clear }] as Call, ALL = [1, 10, 1];
  const c = await mk('rs-gus', 'Gus'), d = await mk('rs-hal', 'Hal'); await on(c); await on(d); assert.deepEqual(await left(c), ALL);
  await a.no(404, ...ask(c, true)); await boss.no(403, ...ask(c, true, 'wrong-pass-1')); assert.deepEqual(await left(c), ALL); await c.ok('GET', '/me');
  let r; for (const x of [undefined, false, null, 1, 'true', {}]) { r = await boss.ok(...ask(c, x)); assert.deepEqual([r.twofa, r.cleared, await left(c)], [true, false, ALL]); } assert.deepEqual((await boss.ok('GET', '/admin/log')).items[0].data, { act: 'pass', uid: c.id });
  const half = await new U().ok(...login('rs-gus', r.password)); for (let i = 0; i < 10; i++) await new U().no(403, 'POST', '/login/2fa', { step: half.step, code: '000000' }); await new U().no(429, 'POST', '/login/2fa', { step: half.step, code: '000000' }); // They tried until it locked
  r = await boss.ok(...ask(c, true)); assert.deepEqual([r.twofa, r.cleared, await left(c), await left(d)], [false, true, [0, 0, 0], ALL]); assert.deepEqual((await boss.ok('GET', '/admin/log')).items[0].data, { act: 'pass', uid: c.id, clear: true }); await d.ok('GET', '/me');
  const u = new U(), l = await u.ok(...login('rs-gus', r.password)); assert.deepEqual([l.twofa, l.renew], [undefined, true]); await u.ok('POST', '/login/renew', { step: l.step, password: P }); assert.deepEqual(await u.ok('GET', '/me/security'), { twofa: false, recovery_left: 0, passkeys: [] });
  await on(Object.assign(u, { id: c.id })); assert.deepEqual(await left(c), ALL); // And they can set it up again right away
});
