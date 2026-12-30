// Locking the trip, polls in chat, the trip plan
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import WebSocket from 'ws';
import { TABLES } from '../worker/backup.ts';
import { expire } from '../worker/expire.ts';
import { balances } from '../shared/calc.ts';
import { groupView } from '../shared/expense.ts';
import { byDay, tripDays } from '../shared/plan.ts';
import { isOver, picksOf, toggle, voters } from '../shared/poll.ts';
import type { HubApi } from '../worker/types.ts';
import { makeDb } from '../worker/util.ts';
import type { Activity, Expense, Group, GroupMe, Member, Message, PlanItem, Poll } from '../shared/types.ts';
import { start, type Res } from './backend.ts';

const kind = process.env.BACKEND || 'd1'; if (process.env.DB_CONFIG_TRIP) process.env.DB_CONFIG = process.env.DB_CONFIG_TRIP;
const back = await start(kind, kind === 'd1' ? 3939 : 3938), B = back.url, db = makeDb(back.db); test.after(() => back.stop());
const PW = 'tabi-kaki-1', HOUR = 36e5, wait = (ms: number) => new Promise(r => setTimeout(r, ms));
class U {
  declare id: number; declare login: string; declare c?: string; declare evs: any[]; declare ws: WebSocket;
  async call(m: string, u: string, body?: object | null): Promise<Res> { const r = await fetch(B + '/api' + u, { method: m, headers: { cookie: this.c || '' }, body: body && JSON.stringify(body) }), sc = r.headers.get('set-cookie'); if (sc) this.c = sc.split(';')[0]; return { s: r.status, j: await r.json().catch(() => null) }; }
  async ok(...a: Parameters<U['call']>): Promise<any> { const r = await this.call(...a); assert.equal(r.s, 200, JSON.stringify([a.slice(0, 2), r])); return r.j; }
  async no(code: number, ...a: Parameters<U['call']>): Promise<any> { const r = await this.call(...a); assert.equal(r.s, code, JSON.stringify([a, r])); return r.j; }
  async listen() { const evs: any[] = this.evs = [], ws = this.ws = new WebSocket(B.replace('http', 'ws') + '/api/ws', { headers: { cookie: this.c } }); await new Promise(r => ws.on('open', r)); ws.on('message', (m: unknown) => { m = String(m); if (m !== 'pong') evs.push(JSON.parse(m as string)); }); }
}
const mk = async (id: string, name = 'Name-' + id) => { const u = new U(); u.login = 'tr' + id; await u.ok('POST', '/register', { login: u.login, name, password: PW }); u.id = (await u.ok('GET', '/me')).user.id; return u; };
const team = async (o: U, list: U[], more: object = {}) => { const G = (await o.ok('POST', '/groups', { name: 'Chiang Mai', base: 'MYR', rates: {}, end_date: '2026-12-31', ...more })).id; await o.ok('POST', `/groups/${G}/invites`, {}); const t = (await o.ok('GET', `/groups/${G}/invites`))[0].link_token; for (const u of list) await u.ok('POST', '/join/' + t); return { G, g: `/groups/${G}`, R: '/rooms/' + encodeURIComponent('g:' + G) }; };
const acts = async (u: U, g: string, what: RegExp): Promise<Activity[]> => (await u.ok('GET', g + '/activity')).items.filter((a: Activity) => what.test(a.action)), n = async (sql: string, ...a: (string | number)[]) => Number((await db.get<{ n: number }>(sql, ...a))!.n);
const job = { var: { db, hub: { emit: async () => {} } as unknown as HubApi }, env: {}, executionCtx: { waitUntil() {} } };

test('locking: the whole trip is read only, except chat and repayments', async () => {
  const [o, a, m, x] = await Promise.all(['o', 'a', 'm', 'x'].map(k => mk(k))), { G, g, R } = await team(o, [a, m], { rates: { THB: 8 } }), E = g + '/expenses'; await o.ok('PUT', `${g}/members/${m.id}`, { can_expenses: true, can_members: true, can_spots: true });
  const exp = (u: U, key: string, more = {}) => ({ title: 'Dinner', amount: '30', currency: 'MYR', date: '2026-12-24', payer_id: u.id, users: [o.id, a.id], client_key: key, ...more }), pay = (key: string, more = {}) => ({ kind: 'transfer', amount: '15', currency: 'MYR', date: '2026-12-31', payer_id: a.id, users: [m.id], client_key: key, ...more });
  // Send a receipt photo (only its header is checked, the content does not matter)
  const photo = async (u: U, eid: number, key: string) => { const r = await fetch(`${B}/api${E}/${eid}/photos?key=${key}`, { method: 'POST', headers: { cookie: u.c!, 'content-type': 'image/jpeg' }, body: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 7)]) }); return { s: r.status, j: await r.json() as { photos: number[]; error: string } }; };
  const all = async (u: U) => (await u.ok('GET', g)).expenses as { id: number; kind: string; may_edit: boolean }[], one = async (u: U, id: number) => (await all(u)).find(e => e.id === id)!;
  const { id } = await a.ok('POST', E, exp(a, 'k1')), old = (await a.ok('POST', E, pay('p0'))).id; await a.ok('POST', E, exp(a, 'k0', { currency: 'THB', amount: '80' })); const pic = (await photo(a, id, 'f1')).j.photos[0]!;
  await o.ok('PUT', g + '/about', { about: 'Take it slow' }); const plan = (await o.ok('POST', g + '/plans', { title: 'Night market' })).id, spot = (await o.ok('POST', g + '/spots', { name: 'Hotel', kind: 'meet', lat: 18.7, lng: 98.9 })).id, ward = (await o.ok('POST', g + '/wards', { name: 'Little one', guardian_id: a.id })).id;
  await o.ok('POST', g + '/invites', {}); const inv = (await o.ok('GET', g + '/invites'))[0], here = { minutes: 60, lat: 18.7, lng: 98.9, acc: 10 }; await a.ok('PUT', g + '/place', here); await m.ok('PUT', g + '/place', { ...here, minutes: 'using' }); assert.equal((await o.ok('GET', g + '/places')).list.length, 2);
  assert.equal((await a.ok('GET', g)).group.locked_at, null); assert.equal((await one(a, id)).may_edit, true);
  for (const [u, code] of [[a, 403], [m, 403], [x, 404]] as const) await u.no(code, 'PUT', g + '/lock', { on: true });
  await a.listen(); const t = Date.now(); await o.ok('PUT', g + '/lock', { on: true }); await o.ok('PUT', g + '/lock', { on: true }); // Pressing again does not add another entry
  await wait(150); assert.ok(a.evs.some(e => e.t === 'group' && e.id === G));
  // Anyone sharing their location is stopped, and their devices are told
  assert.deepEqual(a.evs.filter(e => e.t === 'place').map(e => [e.uid, e.place]).sort(), [[a.id, null], [m.id, null]].sort()); a.ws.close(); for (const u of [a, m]) assert.deepEqual(await u.ok('GET', g + '/places'), { list: [], sharing: [] }); await a.ok('POST', '/places', { lat: 1, lng: 1, acc: 1 }); assert.deepEqual((await o.ok('GET', g + '/places')).list, []);
  const at = (await a.ok('GET', g)).group.locked_at; assert.ok(at >= t && at <= Date.now());
  const clean = async () => { const { group, members, expenses } = await o.ok('GET', g); return JSON.stringify([group, members, expenses]); }, before = await clean(), NO = 'The owner locked this trip, so it’s view-only.', PAY = 'The owner locked this trip, so only the owner can change recorded payments.';
  // Every route that changes trip data must be blocked, for the owner too. They are found in the code, so a new one that forgets is noticed
  const src = fs.readdirSync('worker/routes').map(f => fs.readFileSync('worker/routes/' + f, 'utf8')).join('\n'), found = [...src.matchAll(/\.(post|put|delete)\('(\/groups\/:gid[^']*)'/g)].map(r => [r[1]!.toUpperCase(), r[2]!] as const), still = ['PUT /groups/:gid/lock', 'PUT /groups/:gid/notify', 'DELETE /groups/:gid/place', 'POST /groups/:gid/members/:uid/report', 'DELETE /groups/:gid/members/:uid/report', 'POST /groups/:gid/members/:uid/unmute', 'POST /groups/:gid/expenses', 'PUT /groups/:gid/expenses/:eid', 'DELETE /groups/:gid/expenses/:eid', 'PUT /groups/:gid/expenses/:eid/confirm'];
  assert.deepEqual(still.filter(k => !found.some(f => f.join(' ') === k)), []); const shut = [...found.filter(f => !still.includes(f.join(' '))), ['PUT', '/groups/:gid/members/:uid/review'], ['DELETE', '/groups/:gid/members/:uid/review']] as const; assert.ok(shut.length >= 20, String(shut.length));
  for (const u of [o, m, a]) for (const [method, path] of shut) { const to = path.includes('/wards') ? ward : a.id, r = await u.no(403, method, path.replace(':gid', String(G)).replace(':uid', String(to)).replace(':pid', plan).replace(':sid', spot).replace(':iid', inv.id), method === 'DELETE' ? null : { name: 'Changed', about: 'Changed', title: 'Changed', stars: 5, ratio: 10, map: 'google', end_date: '2026-12-30', rates: { THB: 9 }, kind: 'meet', guardian_id: o.id, to: o.id, ...here }); assert.equal(r.error, NO, method + path); }
  for (const [method, path] of shut) await x.no(404, method, path.replace(':gid', String(G)).replace(/:\w+/g, '1'), method === 'DELETE' ? null : {}); // Strangers still only see that it cannot be found
  // Expenses: neither the payer, those who manage expenses nor the owner can add, edit, delete or change photos
  for (const u of [a, m, o]) {
    assert.equal((await one(u, id)).may_edit, false);
    for (const [method, url, body] of [['POST', E, exp(u, 'k2' + u.id)], ['PUT', `${E}/${id}`, { ...exp(a, 'k1'), title: 'Changed', version: 1 }], ['DELETE', `${E}/${id}`], ['DELETE', `${E}/${id}?version=1`], ['DELETE', `${E}/${id}/photos/${pic}`]] as const) assert.equal((await u.no(403, method, url, body)).error, NO, method + url);
    const r = await photo(u, id, 'f2' + u.id); assert.deepEqual([r.s, r.j.error], [403, NO]);
  }
  // Recorded repayments: neither the payer, the receiver nor those who manage expenses can edit or delete them; repayments nobody owes cannot be recorded either (the rules are in the next test)
  for (const u of [a, m]) {
    assert.equal((await one(u, old)).may_edit, false);
    for (const [method, url, body] of [['PUT', `${E}/${old}`, pay('p0', { amount: '1', version: 1 })], ['DELETE', `${E}/${old}`]] as const) assert.equal((await u.no(403, method, url, body)).error, PAY);
    assert.equal((await u.no(403, 'POST', E, pay('p1' + u.id))).error, u === a ? 'You don’t owe this person anything. See “Fewest payments”.' : 'This person doesn’t owe you anything. See “Fewest payments”.');
  }
  assert.equal((await m.no(403, 'POST', E, pay('p1x', { payer_id: o.id, users: [a.id] }))).error, 'The owner locked this trip, so only the owner can record payments for other people.');
  // An invitation link does not get anyone in; for those already in the trip it still opens
  for (const k of [inv.link_token, inv.qr_token]) { for (const method of ['GET', 'POST']) assert.equal((await x.no(403, method, '/join/' + k)).error, 'The owner locked this trip, so no one can join right now.'); assert.equal((await a.ok('GET', '/join/' + k)).joined, true); assert.equal((await a.ok('POST', '/join/' + k)).id, G); }
  assert.equal(await clean(), before);
  // Something that arrived before locking is still recognised when it is sent again
  assert.deepEqual(await a.ok('POST', E, exp(a, 'k1')), { id, dup: true }); assert.deepEqual(await a.ok('POST', E, pay('p0')), { id: old, dup: true }); assert.deepEqual((await photo(a, id, 'f1')).j.photos, [pic]);
  // The owner records, edits, adds photos and deletes for others; a repayment cannot be turned into an expense to get around it
  const p = (await o.ok('POST', E, pay('p2'))).id; assert.equal((await one(o, p)).may_edit, true); assert.equal((await one(a, p)).may_edit, false); await o.ok('PUT', `${E}/${p}`, pay('p2', { amount: '12', version: 1 })); assert.equal((await photo(o, p, 'f4')).s, 200); await o.ok('PUT', `${E}/${old}`, pay('p0', { amount: '14', version: 1 }));
  await o.ok('PUT', `${E}/${p}`, { ...exp(a, 'zz'), users: [m.id], version: 2 }); assert.deepEqual((await all(a)).map(e => e.kind).sort(), ['expense', 'expense', 'transfer', 'transfer']); await o.ok('DELETE', `${E}/${p}`);
  // Chat works as usual: talking, deleting, pinning, voting, reporting and my own notification settings
  const key = (k: string) => ({ client_key: k }), msg = (await a.ok('POST', R + '/messages', { body: 'Still talking', ...key('c1') })).id; await m.ok('POST', R + '/read', { id: msg }); await m.ok('PUT', `${R}/pins/${msg}`, {}); await a.ok('DELETE', `${R}/pins/${msg}`);
  const poll = (await a.ok('POST', R + '/polls', { ask: 'Where to next?', options: ['Japan', 'Taiwan'], ends_at: Date.now() + HOUR })).id; await m.ok('PUT', `${R}/polls/${poll}/vote`, { picks: [1] }); await a.ok('PUT', g + '/notify', { chat: 'mention', expense: false }); assert.equal((await a.ok('GET', g)).me.notify_chat, 'mention');
  await a.ok('POST', `${g}/members/${m.id}/report`, { reason: 'Keeps spamming' }); assert.equal((await a.ok('GET', `${g}/members/${m.id}/report`)).mine, true); await a.ok('DELETE', `${g}/members/${m.id}/report`); assert.equal((await a.ok('GET', `${g}/members/${m.id}/reviews`)).can, false);
  // Unlocking brings everything back
  await o.ok('PUT', g + '/lock', { on: false }); assert.equal((await a.ok('GET', `${g}/members/${m.id}/reviews`)).can, true); await a.ok('POST', E, exp(a, 'k3')); await a.ok('POST', E, pay('p3')); await a.ok('PUT', `${E}/${id}`, { ...exp(a, 'k1'), title: 'Dinner, two tables', version: 1 }); await m.ok('DELETE', `${E}/${id}`); await o.ok('PUT', `${g}/plans/${plan}`, { title: 'Sunday market' }); await a.ok('PUT', g + '/place', here); await x.ok('POST', '/join/' + inv.link_token); await x.ok('DELETE', `${g}/members/${x.id}`);
  assert.deepEqual((await acts(o, g, /lock/)).map(v => [v.action, v.actor_id]), [['group.unlock', o.id], ['group.lock', o.id]]); await o.ok('PUT', g + '/lock', { on: 'yes' }); assert.equal((await a.ok('GET', g)).group.locked_at, null); // Only true counts
  // Members of a locked trip can still delete their account
  await o.ok('PUT', g + '/lock', { on: true }); const { step } = await m.ok('POST', '/me/delete/check', { password: PW }); await m.ok('POST', '/me/delete', { step, login: m.login }); assert.equal((await o.ok('GET', g)).members.find((v: { id: number }) => v.id === m.id).status, 'left');
});

test('repayments after locking: the payer sends and the receiver confirms, the receiver records directly, and the payer confirms anything above what is owed', async () => {
  const [me, hk, xin, hj, kx, jing] = await Promise.all([mk('r1', 'you'), mk('r2', 'HK Lye'), mk('r3', 'Xin Er'), mk('r4', 'HJ Lye'), mk('r5', 'KX'), mk('r6', 'Jing')]) as [U, U, U, U, U, U], { G, g } = await team(me, [hk, xin, hj, kx, jing], { rates: { THB: 8 } }), E = g + '/expenses'; let key = 0;
  const bill = (u: U, amount: string, users: U[], weights: string[]) => u.ok('POST', E, { title: 'Shared', amount, currency: 'MYR', date: '2026-12-24', payer_id: u.id, users: users.map(x => x.id), split: 'exact', weights, client_key: 'b' + ++key });
  const pay = (from: U, to: U, amount: string, currency = 'MYR') => ({ kind: 'transfer', amount, currency, date: '2026-12-31', time: '10:00:00', payer_id: from.id, users: [to.id], client_key: 'r' + ++key }), view = async (u: U = me) => await u.ok('GET', g), name = new Map([me, hk, xin, hj, kx, jing].map(u => [u.id, u.login.slice(2)]));
  const plan = async () => (await view()).transfers.map((t: { from: number; to: number; amount: number }) => [name.get(t.from), name.get(t.to), t.amount]), nets = async () => JSON.stringify((await view()).households.map((h: { user_id: number; net: number }) => [h.user_id, h.net])), item = async (id: number, u: U = me) => (await view(u)).expenses.find((e: { id: number }) => e.id === id), ok = (u: U, id: number, on = true) => u.ok('PUT', `${E}/${id}/confirm`, { on });
  await bill(hk, '911.67', [xin, hj, kx, jing], ['308.28', '288.62', '242.54', '72.23']); await bill(me, '143.40', [jing], ['143.40']); await me.ok('PUT', `${g}/members/${xin.id}`, { can_expenses: true });
  const start = [['r3', 'r2', 30828], ['r4', 'r2', 28862], ['r5', 'r2', 24254], ['r6', 'r1', 14340], ['r6', 'r2', 7223]]; assert.deepEqual(await plan(), start); await me.ok('PUT', g + '/lock', { on: true }); assert.deepEqual(await plan(), start); const zero = await nets();
  // Jing can only pay back "me" or HK; once sent it does not count yet, and nobody can record for others
  for (const to of [xin, hj, kx]) assert.equal((await jing.no(403, 'POST', E, pay(jing, to, '10'))).error, 'You don’t owe this person anything. See “Fewest payments”.');
  assert.equal((await xin.no(403, 'POST', E, pay(kx, hk, '10'))).error, 'The owner locked this trip, so only the owner can record payments for other people.');
  const one = pay(jing, hk, '72.23'), a = await jing.ok('POST', E, one); assert.equal(a.confirm_by, hk.id); assert.deepEqual(await jing.ok('POST', E, one), { id: a.id, dup: true, confirm_by: hk.id }); assert.equal(await nets(), zero); assert.deepEqual(await plan(), start);
  assert.deepEqual([await item(a.id), await item(a.id, jing), await item(a.id, hk), await item(a.id, kx)].map(e => [e.confirm_by, e.may_edit, e.may_photo]), [[hk.id, false, true], [hk.id, false, true], [hk.id, false, true], [hk.id, false, false]]);
  // While one is waiting between two people nobody can record another (the same money would count twice); paying someone else back is not affected
  for (const [u, p] of [[jing, pay(jing, hk, '1')], [hk, pay(jing, hk, '72.23')], [me, pay(jing, hk, '72.23')]] as const) assert.equal((await u.no(400, 'POST', E, p)).error, 'A payment between these two is still waiting to be confirmed. Please deal with that one first.');
  const b = await jing.ok('POST', E, pay(jing, me, '143.40')); assert.equal(b.confirm_by, me.id);
  // Only the receiver can confirm, not the sender, the owner or those who manage expenses. It cannot be edited, only withdrawn
  for (const u of [jing, me, xin, kx]) assert.equal((await u.no(403, 'PUT', `${E}/${a.id}/confirm`, { on: true })).error, 'The other person has to confirm this payment.');
  await jing.no(400, 'PUT', `${E}/${a.id}`, { ...one, amount: '1', version: 1 }); await me.no(400, 'PUT', `${E}/${a.id}`, { ...one, amount: '1', version: 1 }); for (const u of [kx, hk]) assert.equal((await u.no(403, 'DELETE', `${E}/${a.id}`)).error, 'Only the person who sent it can take it back.');
  // Both sides can add transfer screenshots; they stay after confirming and more can be added, but what was recorded cannot change
  const photo = async (u: U, eid: number) => { const r = await fetch(`${B}/api${E}/${eid}/photos?key=${++key}`, { method: 'POST', headers: { cookie: u.c!, 'content-type': 'image/jpeg' }, body: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 7)]) }); return r.status; };
  assert.deepEqual([await photo(jing, a.id), await photo(hk, a.id), await photo(kx, a.id), await photo(xin, a.id)], [200, 200, 403, 403]); const [p1] = (await item(a.id)).photos; await jing.ok('DELETE', `${E}/${a.id}/photos/${p1}`);
  await ok(hk, a.id); await ok(hk, a.id); await hk.no(409, 'PUT', `${E}/${a.id}/confirm`, { on: false }); assert.deepEqual(await plan(), start.slice(0, 4)); const done = await item(a.id, jing); assert.deepEqual([done.confirm_by, done.photos.length, done.may_edit, done.may_photo], [null, 1, false, true]); assert.equal(await photo(hk, a.id), 200); assert.equal(await photo(xin, a.id), 403);
  for (const u of [jing, hk]) { await u.no(403, 'DELETE', `${E}/${a.id}`); await u.no(403, 'DELETE', `${E}/${a.id}/photos/${done.photos[0]}`); }
  // Not received: sent back, it does not count and can be sent again; the sender can also withdraw it
  await ok(me, b.id, false); assert.equal(await item(b.id), undefined); assert.deepEqual(await plan(), start.slice(0, 4)); await me.no(404, 'PUT', `${E}/${b.id}/confirm`, { on: true }); const b2 = await jing.ok('POST', E, pay(jing, me, '143.40')); await jing.ok('DELETE', `${E}/${b2.id}`); const b3 = await jing.ok('POST', E, pay(jing, me, '143.40')); await me.ok('DELETE', `${E}/${b3.id}`);
  // KX pays back a part and HK records it directly: it counts right away and nobody else's repayments change
  assert.equal((await hk.ok('POST', E, pay(kx, hk, '100'))).confirm_by, undefined); assert.deepEqual(await plan(), [['r3', 'r2', 30828], ['r4', 'r2', 28862], ['r5', 'r2', 14254], ['r6', 'r1', 14340]]);
  assert.equal((await hk.no(403, 'POST', E, pay(me, hk, '5'))).error, 'This person doesn’t owe you anything. See “Fewest payments”.');
  // Even one cent too much needs KX to confirm; if KX says the amount is wrong it goes back; the exact amount counts right away
  const c = await hk.ok('POST', E, pay(kx, hk, '142.55')); assert.equal(c.confirm_by, kx.id); await hk.no(403, 'PUT', `${E}/${c.id}/confirm`, { on: true }); await ok(kx, c.id, false); const c2 = await hk.ok('POST', E, pay(kx, hk, '1140.32', 'THB')); assert.equal(c2.confirm_by, undefined); assert.deepEqual(await plan(), [['r3', 'r2', 30828], ['r4', 'r2', 28862], ['r6', 'r1', 14340]]);
  // If someone paid too much, the receiver gives it back once confirmed and nobody else changes; after that it is settled
  const d = await hk.ok('POST', E, pay(hj, hk, '300')); assert.equal(d.confirm_by, hj.id); await ok(hj, d.id); assert.deepEqual(await plan(), [['r3', 'r2', 30828], ['r6', 'r1', 14340], ['r2', 'r4', 1138]]);
  const d2 = await hk.ok('POST', E, pay(hk, hj, '11.38')); assert.equal(d2.confirm_by, hj.id); await ok(hj, d2.id); assert.deepEqual(await plan(), [['r3', 'r2', 30828], ['r6', 'r1', 14340]]);
  // The owner recording for others counts right away; receiving more than is owed still needs the other person to confirm
  assert.equal((await me.ok('POST', E, pay(xin, hk, '296.90'))).confirm_by, undefined); const e = await me.ok('POST', E, pay(jing, me, '150')); assert.equal(e.confirm_by, jing.id);
  // After unlocking, those still waiting can be handled as before; new ones need no confirmation, as usual
  await me.ok('PUT', g + '/lock', { on: false }); await ok(jing, e.id); const f = await me.ok('POST', E, pay(me, jing, '6.60')); assert.equal(f.confirm_by, undefined); assert.equal((await item(f.id, jing)).may_edit, true);
  const log = (await acts(me, g, /^expense\.(ask|confirm|refuse|withdraw)$/)).reverse().map(v => [v.action.slice(8), name.get(v.actor_id)]); assert.deepEqual(log, [['ask', 'r6'], ['ask', 'r6'], ['confirm', 'r2'], ['refuse', 'r1'], ['ask', 'r6'], ['withdraw', 'r6'], ['ask', 'r6'], ['withdraw', 'r1'], ['ask', 'r2'], ['refuse', 'r5'], ['ask', 'r2'], ['confirm', 'r4'], ['ask', 'r2'], ['confirm', 'r4'], ['ask', 'r1'], ['confirm', 'r6']]);
  // The receiver deleted their account: nobody can confirm, so it cannot be sent
  await bill(hk, '50', [jing], ['50']); await me.ok('PUT', g + '/lock', { on: true }); const t = (await view()).transfers.find((x: { from: number; to: number }) => x.from === jing.id && x.to === hk.id); assert.ok(t); const { step } = await hk.ok('POST', '/me/delete/check', { password: PW }); await hk.ok('POST', '/me/delete', { step, login: hk.login });
  for (const u of [jing, me]) assert.equal((await u.no(400, 'POST', E, pay(jing, hk, '1'))).error, 'Someone on the list isn’t in this trip.'); // The same as when it is not locked
});
test('who pays whom after locking: only takes off what was paid and never changes people; the totals are right however it is paid', () => {
  const T = 1000, bill = (id: number, payer: number, amount: number, users: number[]) => ({ id, kind: 'expense', title: '', place: '', note: '', date: '2026-12-24', time: null, amount, currency: 'MYR', payer_id: payer, users, weights: users.map(() => 1), split: 'equal', version: 1, created_by: payer, created_at: 1, photos: [] }) as Expense;
  const back = (id: number, from: number, to: number, amount: number, confirm_by: number | null = null) => ({ ...bill(id, from, amount, [to]), kind: 'transfer', created_at: T + id, confirm_by }) as Expense, run = (list: Expense[], locked_at: number | null = T) => groupView({ group: { base: 'MYR', rates: {}, locked_at } as unknown as Group, me: { id: 1, owner: true, can_expenses: true } as GroupMe, members: [1, 2, 3, 4, 5, 6].map(id => ({ id, status: 'active', is_ward: 0, guardian_id: null })) as unknown as Member[], expenses: list }).transfers;
  let seed = 7; const rnd = (n: number) => (seed = seed * 16807 % 2147483647) % n;
  for (let k = 0; k < 300; k++) {
    const bills = Array.from({ length: 2 + rnd(6) }, (_, i) => bill(i + 1, 1 + rnd(6), 100 + rnd(90000), [1, 2, 3, 4, 5, 6].filter(() => rnd(3)).concat(1).filter((x, n, l) => l.indexOf(x) === n))), plan = run(bills); assert.deepEqual(plan, run(bills, null)); if (!plan.length) continue;
    const list = [...bills]; let left = plan.map(t => ({ ...t })); // Pay back along the list, in part or in full each time
    for (let n = 0; n < 6; n++) { const t = left[rnd(left.length)]!, v = rnd(2) ? t.amount : 1 + rnd(t.amount); list.push(back(100 + n, t.from, t.to, v)); t.amount -= v; left = left.filter(x => x.amount); assert.deepEqual(run(list), left); if (!left.length) break; }
    assert.deepEqual(run([...list, back(200, 1, 2, 5000, 2)]), left); // Those waiting for confirmation do not count
    if (left.length) { const t = left[rnd(left.length)]!, v = t.amount + 1 + rnd(3000); assert.deepEqual(run([...list, back(250, t.from, t.to, v)]), [...left.filter(x => x !== t), { from: t.to, to: t.from, amount: v - t.amount }]); } // Paid too much: the receiver gives it back, nobody else changes
    list.push(back(300, 1 + rnd(3), 4 + rnd(3), 1 + rnd(50000))); const rest = run(list), net = balances(list, [1, 2, 3, 4, 5, 6], 'MYR', {}).list; for (const b of net) assert.equal(rest.reduce((s, t) => s + (t.from === b.user_id ? t.amount : t.to === b.user_id ? -t.amount : 0), b.net), 0); // Paid too much, or to someone else: after following the suggestions everyone is at zero
    assert.equal(new Set(rest.map(t => [t.from, t.to].sort().join('-'))).size, rest.length); // Only one line per pair, and never both ways
     assert.ok(rest.every(t => t.amount > 0));
  }
});

test('polls: starting, voting, changing, taking back, closing, ending early', async () => {
  const [o, a, b, x] = await Promise.all([mk('p1', 'Cara'), mk('p2', 'Dan'), mk('p3', 'Mei'), mk('p4', 'Out')]), { G, g, R } = await team(o, [a, b]), soon = Date.now() + HOUR, ask = { ask: ' Where to tomorrow? ', options: ['Elephant camp', ' Night market ', '', 'Rest at the guesthouse'], ends_at: soon }; for (const u of [a, b]) await u.listen();
  for (const v of [{ ask: '' }, { ask: 'text'.repeat(201) }, { options: ['One'] }, { options: ['', ' ', 'One'] }, { options: ['Same', ' Same '] }, { options: Array.from({ length: 11 }, (_, i) => 'x' + i) }, { options: ['text'.repeat(81), 'b'] }, { options: 'ab' }, { options: [1, 2] }, { ends_at: undefined }, { ends_at: null }, { ends_at: 'x' }, { ends_at: Date.now() - 1 }, { ends_at: Date.now() + 367 * 864e5 }, { ends_at: 1.5 + soon }]) await o.no(400, 'POST', R + '/polls', { ...ask, ...v });
  await x.no(404, 'POST', R + '/polls', ask); assert.equal(await n('SELECT count(*) n FROM messages WHERE room=?', 'g:' + G), 0);
  const m: Message = await o.ok('POST', R + '/polls', { ...ask, client_key: 'poll-1' }), V = `${R}/polls/${m.id}/vote`; assert.deepEqual([m.kind, m.body, m.poll], ['poll', 'Where to tomorrow?', { options: ['Elephant camp', 'Night market', 'Rest at the guesthouse'].map(text => ({ text, by: [] })), multi: false, ends_at: soon, closed_at: null }]);
  assert.deepEqual((await o.ok('POST', R + '/polls', { ...ask, client_key: 'poll-1' })), m); assert.equal(await n('SELECT count(*) n FROM polls p JOIN messages m ON m.id=p.message_id WHERE m.room=?', 'g:' + G), 1); // Sending again does not start two
  const who = (p: Poll) => p.options.map(v => v.by.map(y => y.name)), see = async (u: U): Promise<Poll> => (await u.ok('GET', R + '/messages')).items.find((v: Message) => v.id === m.id).poll;
  assert.deepEqual(who(await a.ok('PUT', V, { picks: [0] })), [['Dan'], [], []]); assert.deepEqual(who(await b.ok('PUT', V, { picks: [0] })), [['Dan', 'Mei'], [], []]); assert.deepEqual(who(await a.ok('PUT', V, { picks: [1] })), [['Mei'], ['Dan'], []]); assert.deepEqual(who(await b.ok('PUT', V, { picks: [] })), [[], ['Dan'], []]); assert.deepEqual(who(await see(o)), [[], ['Dan'], []]);
  await wait(150); assert.deepEqual(b.evs.filter(e => e.t === 'poll').map(e => [e.id, e.room, who(e.poll)]).at(-1), [m.id, 'g:' + G, [[], ['Dan'], []]]); assert.equal(b.evs.find(e => e.t === 'msg').msg.poll.options.length, 3);
  for (const picks of [[0, 1], [3], [-1], ['0'], [0.5], [null], undefined, 'x']) await a.no(400, 'PUT', V, { picks }); await x.no(404, 'PUT', V, { picks: [0] }); await a.no(404, 'PUT', `${R}/polls/999999/vote`, { picks: [0] }); const text = await a.ok('POST', R + '/messages', { body: 'Just talking' }); await a.no(404, 'PUT', `${R}/polls/${text.id}/vote`, { picks: [0] });
  // Using this poll's id in another trip finds nothing
  const H = await team(x, []); await x.no(404, 'PUT', `${H.R}/polls/${m.id}/vote`, { picks: [0] }); await x.no(404, 'POST', `${H.R}/polls/${m.id}/end`);
  // Multiple choice
  const many: Message = await a.ok('POST', R + '/polls', { ...ask, ask: 'What to eat', multi: true }), W = `${R}/polls/${many.id}/vote`; assert.deepEqual(who(await b.ok('PUT', W, { picks: [2, 0, 2] })), [['Mei'], [], ['Mei']]); assert.equal(voters(await o.ok('PUT', W, { picks: [0] })), 2);
  // What replies, pins, the home page and notifications use
  const re = await b.ok('POST', R + '/messages', { body: 'I vote for the night market', reply_to: m.id }); assert.deepEqual([re.reply.kind, re.reply.body], ['poll', 'Where to tomorrow?']); const { pins } = await b.ok('PUT', `${R}/pins/${m.id}`); assert.deepEqual([pins[0].kind, pins[0].body], ['poll', 'Where to tomorrow?']);
  // Closed: no more votes, but the result is still visible; only the person who started it can end it early
  await b.no(403, 'POST', `${R}/polls/${m.id}/end`); const p: Poll = await o.ok('POST', `${R}/polls/${m.id}/end`); assert.ok(p.closed_at! <= Date.now() && isOver(p, Date.now())); assert.equal((await o.ok('POST', `${R}/polls/${m.id}/end`)).closed_at, p.closed_at); assert.equal((await b.no(400, 'PUT', V, { picks: [0] })).error, 'This poll has ended.'); assert.deepEqual(who(await see(b)), [[], ['Dan'], []]);
  await db.run('UPDATE polls SET ends_at=? WHERE message_id=?', Date.now() - 1, many.id); await wait(50); await b.no(400, 'PUT', W, { picks: [1] }); assert.equal((await a.ok('POST', `${R}/polls/${many.id}/end`)).closed_at, null);
  // Muted: cannot start one, but can vote
  const c: Message = await o.ok('POST', R + '/polls', { ...ask, ask: 'What time do we leave' }); await db.run('UPDATE members SET muted_at=1 WHERE group_id=? AND user_id=?', G, a.id); await wait(50); await a.no(403, 'POST', R + '/polls', ask); assert.deepEqual(who(await a.ok('PUT', `${R}/polls/${c.id}/vote`, { picks: [2] })), [[], [], ['Dan']]);
  // Someone who left: the vote still counts but can no longer change
  await b.ok('PUT', `${R}/polls/${c.id}/vote`, { picks: [2] }); await b.ok('DELETE', `${g}/members/${b.id}`); await b.no(404, 'PUT', `${R}/polls/${c.id}/vote`, { picks: [0] });
  // Message deleted: neither the content nor the votes are sent out
  await a.no(403, 'DELETE', `${R}/messages/${c.id}`); await o.ok('DELETE', `${R}/messages/${c.id}`); const gone = (await a.ok('GET', R + '/messages')).items.find((v: Message) => v.id === c.id); assert.deepEqual([gone.deleted, gone.body, gone.poll], [true, '', undefined]); await a.no(404, 'PUT', `${R}/polls/${c.id}/vote`, { picks: [0] }); for (const u of [a, b]) u.ws.close();
  // Not in direct messages
  const D = '/rooms/' + encodeURIComponent('d:' + [o.id, a.id].sort((v, w) => v - w).join(':')); await o.no(400, 'POST', D + '/polls', ask);
  // When the retention period is over, the poll goes together with the message
  assert.ok(await n('SELECT count(*) n FROM poll_votes') > 0); await db.run('UPDATE messages SET at=? WHERE room=?', Date.parse('2026-12-20T00:00:00+08:00'), 'g:' + G); await expire(job, Date.parse('2030-06-01T03:00:00+08:00')); assert.deepEqual([await n('SELECT count(*) n FROM messages WHERE room=?', 'g:' + G), await n('SELECT count(*) n FROM polls'), await n('SELECT count(*) n FROM poll_votes')], [0, 0, 0]);
});

test('polls in groups: people who join later cannot see or vote in earlier ones', async () => {
  const [o, a, b, d] = await Promise.all(['c1', 'c2', 'c3', 'c4'].map(k => mk(k))); const { g } = await team(o, [a, b, d]), { id } = await o.ok('POST', '/circles', { users: [a.id, b.id], name: 'Group' }), R = '/rooms/' + encodeURIComponent('s:' + id), ask = { ask: 'Cake flavour', options: ['Chocolate', 'Strawberry'], ends_at: Date.now() + HOUR };
  const m: Message = await a.ok('POST', R + '/polls', ask); await o.ok('POST', `/circles/${id}/members`, { users: [d.id] }); await d.listen(); await b.ok('PUT', `${R}/polls/${m.id}/vote`, { picks: [1] }); await d.no(404, 'PUT', `${R}/polls/${m.id}/vote`, { picks: [1] }); await d.no(404, 'POST', `${R}/polls/${m.id}/end`);
  await wait(150); assert.deepEqual(d.evs.filter(e => e.t === 'poll'), []); assert.doesNotMatch(JSON.stringify(await d.ok('GET', R + '/messages')), /Cake|Strawberry/); await d.ok('POST', R + '/polls', ask); const me = (await b.ok('GET', '/me')).circles.find((c: { id: number }) => c.id === id); assert.deepEqual([me.kind, me.last], ['poll', 'Cake flavour']); d.ws.close(); void g;
});

test('the plan: who can edit, the history, links to places', async () => {
  const [o, a, b, x] = await Promise.all(['t1', 't2', 't3', 't4'].map(k => mk(k))), { G, g } = await team(o, [a, b], { start_date: '2026-12-28' }), P = g + '/plans', H = await team(x, []); await o.ok('PUT', `${g}/members/${a.id}`, { can_expenses: false, can_members: false, can_spots: true }); await o.ok('PUT', `${g}/members/${b.id}`, { can_expenses: true, can_members: true, can_spots: false });
  const see = async (u: U): Promise<{ about: string; plans: PlanItem[] }> => (await u.ok('GET', g)).group, ITEM = { title: ' Elephant camp ', day: '2026-12-29', time: '09:30', note: 'Bring swimwear' }; assert.deepEqual([(await see(b)).about, (await see(b)).plans], ['', []]);
  const sid = (await a.ok('POST', g + '/spots', { name: 'Elephant camp', kind: 'fun', lat: 18.7, lng: 98.9 }).catch(() => a.ok('POST', g + '/spots', { name: 'Elephant camp', kind: 'meet', lat: 18.7, lng: 98.9 }))).id, hid = (await x.ok('POST', H.g + '/spots', { name: 'From another trip', kind: 'meet', lat: 1, lng: 1 })).id;
  for (const [u, code] of [[b, 403], [x, 404]] as const) { await u.no(code, 'POST', P, ITEM); await u.no(code, 'PUT', g + '/about', { about: 'x' }); }
  for (const v of [{ title: '' }, { title: 'text'.repeat(81) }, { note: 'text'.repeat(501) }, { day: '2026-02-30' }, { day: 5 }, { time: '24:00' }, { time: '9:30' }, { time: 930 }, { spot_id: hid }, { spot_id: 'x' }, { spot_id: 999999 }]) await a.no(400, 'POST', P, { ...ITEM, ...v });
  await o.ok('PUT', g + '/about', { about: ' Four days, taking it slow.\nMostly elephants and the night market. ' }); await o.ok('PUT', g + '/about', { about: 'Four days, taking it slow.\nMostly elephants and the night market.' }); assert.equal((await see(b)).about, 'Four days, taking it slow.\nMostly elephants and the night market.'); await o.no(400, 'PUT', g + '/about', { about: 'text'.repeat(1001) });
  const { id } = await a.ok('POST', P, { ...ITEM, spot_id: sid }), { id: loose } = await o.ok('POST', P, { title: 'Find a good curry noodle place' }); assert.deepEqual((await see(b)).plans, [{ id, user_id: a.id, day: '2026-12-29', time: '09:30', title: 'Elephant camp', note: 'Bring swimwear', spot_id: sid }, { id: loose, user_id: o.id, day: null, time: null, title: 'Find a good curry noodle place', note: '', spot_id: null }]);
  // It can be edited no matter who added it; without changes there is no entry
  await o.ok('PUT', `${P}/${id}`, { ...ITEM, spot_id: sid }); await o.ok('PUT', `${P}/${id}`, { ...ITEM, time: '10:00', spot_id: sid }); await b.no(403, 'PUT', `${P}/${id}`, ITEM); await b.no(403, 'DELETE', `${P}/${id}`); await x.no(404, 'PUT', `${H.g}/plans/${id}`, ITEM); await x.no(404, 'DELETE', `${H.g}/plans/${id}`);
  // The place was deleted: the plan stays and is just no longer linked to the map; the history still has the original name
  await a.ok('DELETE', `${g}/spots/${sid}`); assert.equal((await see(b)).plans[0].spot_id, null); await a.ok('DELETE', `${P}/${loose}`); await a.no(404, 'DELETE', `${P}/${loose}`); assert.equal((await see(b)).plans.length, 1);
  const l = await acts(b, g, /plan|about/); assert.deepEqual(l.map(v => v.action).reverse(), ['group.about', 'plan.create', 'plan.create', 'plan.update', 'plan.delete']); const u = l.find(v => v.action === 'plan.update')!; assert.deepEqual([u.entity_id, u.data.before.time, u.data.after.time, u.data.after.spot], [id, '09:30', '10:00', 'Elephant camp']);
  // The daily backup must include the new tables, with the tables others refer to coming first
  for (const t of ['plans', 'polls', 'poll_votes']) assert.ok(TABLES.includes(t), t); assert.ok(TABLES.indexOf('spots') < TABLES.indexOf('plans') && TABLES.indexOf('messages') < TABLES.indexOf('polls') && TABLES.indexOf('polls') < TABLES.indexOf('poll_votes'));
  // The last one in the trip deletes their account: the plan is cleared too, while votes they cast stay
  await a.ok('DELETE', `${g}/members/${a.id}`); await b.ok('DELETE', `${g}/members/${b.id}`); const { step } = await o.ok('POST', '/me/delete/check', { password: PW }); await o.ok('POST', '/me/delete', { step, login: o.login }); assert.deepEqual([await n('SELECT count(*) n FROM plans WHERE group_id=?', G), (await db.get<{ about: string }>('SELECT about FROM trip_groups WHERE id=?', G))!.about], [0, '']);
});

test('how the plan is ordered and how poll options behave', () => {
  const p = (id: number, day: string | null, time: string | null = null): PlanItem => ({ id, user_id: 1, day, time, title: String(id), note: '', spot_id: null }), T = { start_date: '2026-12-30', end_date: '2027-01-02' }, ids = (g: typeof T, l: PlanItem[]) => byDay(g, l).map(d => [d.day, d.list.map(x => x.id)]);
  assert.deepEqual(tripDays(T), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']); assert.deepEqual([tripDays({ start_date: null, end_date: '2027-01-02' }), tripDays({ start_date: '2026-01-01', end_date: '2026-02-01' }), tripDays({ start_date: '2026-01-01', end_date: '2026-01-31' }).length], [[], [], 31]);
  assert.deepEqual(ids(T, [p(1, '2026-12-31', '18:00'), p(2, '2026-12-31', '09:00'), p(3, '2026-12-31'), p(4, null), p(5, '2027-01-05'), p(6, '2026-12-31', '09:00')]), [['2026-12-30', []], ['2026-12-31', [3, 2, 6, 1]], ['2027-01-01', []], ['2027-01-02', []], ['2027-01-05', [5]], [null, [4]]]);
  const poll = (multi: boolean, by: number[][]): Poll => ({ options: by.map(l => ({ text: 'x', by: l.map(id => ({ id, name: '' })) })), multi, ends_at: 10, closed_at: null }); assert.deepEqual([toggle([0], 1, false), toggle([0], 0, false), toggle([1], 0, true), toggle([0, 1], 0, true)], [[1], [], [0, 1], [1]]); assert.equal(voters(poll(true, [[1, 2], [1]])), 2); assert.deepEqual(picksOf(poll(true, [[1, 2], [1], [2]]), 1), [0, 1]); assert.deepEqual([isOver(poll(false, []), 9), isOver(poll(false, []), 10)], [false, true]);
});
