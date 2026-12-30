// 锁团、聊天投票、行程规划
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
import { start, type Res, ZH } from './backend.ts';

const kind = process.env.BACKEND || 'd1'; if (process.env.DB_CONFIG_TRIP) process.env.DB_CONFIG = process.env.DB_CONFIG_TRIP;
const back = await start(kind, kind === 'd1' ? 3939 : 3938), B = back.url, db = makeDb(back.db); test.after(() => back.stop());
const PW = 'tabi-kaki-1', HOUR = 36e5, wait = (ms: number) => new Promise(r => setTimeout(r, ms));
class U {
  declare id: number; declare login: string; declare c?: string; declare evs: any[]; declare ws: WebSocket;
  async call(m: string, u: string, body?: object | null): Promise<Res> { const r = await fetch(B + '/api' + u, { method: m, headers: { cookie: this.c || '', ...(!this.c && ZH) }, body: body && JSON.stringify(body) }), sc = r.headers.get('set-cookie'); if (sc) this.c = sc.split(';')[0]; return { s: r.status, j: await r.json().catch(() => null) }; }
  async ok(...a: Parameters<U['call']>): Promise<any> { const r = await this.call(...a); assert.equal(r.s, 200, JSON.stringify([a.slice(0, 2), r])); return r.j; }
  async no(code: number, ...a: Parameters<U['call']>): Promise<any> { const r = await this.call(...a); assert.equal(r.s, code, JSON.stringify([a, r])); return r.j; }
  async listen() { const evs: any[] = this.evs = [], ws = this.ws = new WebSocket(B.replace('http', 'ws') + '/api/ws', { headers: { cookie: this.c } }); await new Promise(r => ws.on('open', r)); ws.on('message', (m: unknown) => { m = String(m); if (m !== 'pong') evs.push(JSON.parse(m as string)); }); }
}
const mk = async (id: string, name = '名-' + id) => { const u = new U(); u.login = 'tr' + id; await u.ok('POST', '/register', { login: u.login, name, password: PW }); u.id = (await u.ok('GET', '/me')).user.id; return u; };
const team = async (o: U, list: U[], more: object = {}) => { const G = (await o.ok('POST', '/groups', { name: '清迈', base: 'MYR', rates: {}, end_date: '2026-12-31', ...more })).id; await o.ok('POST', `/groups/${G}/invites`, {}); const t = (await o.ok('GET', `/groups/${G}/invites`))[0].link_token; for (const u of list) await u.ok('POST', '/join/' + t); return { G, g: `/groups/${G}`, R: '/rooms/' + encodeURIComponent('g:' + G) }; };
const acts = async (u: U, g: string, what: RegExp): Promise<Activity[]> => (await u.ok('GET', g + '/activity')).items.filter((a: Activity) => what.test(a.action)), n = async (sql: string, ...a: (string | number)[]) => Number((await db.get<{ n: number }>(sql, ...a))!.n);
const job = { var: { db, hub: { emit: async () => {} } as unknown as HubApi }, env: {}, executionCtx: { waitUntil() {} } };

test('锁团：整个团只能看，只剩聊天和还款', async () => {
  const [o, a, m, x] = await Promise.all(['o', 'a', 'm', 'x'].map(k => mk(k))), { G, g, R } = await team(o, [a, m], { rates: { THB: 8 } }), E = g + '/expenses'; await o.ok('PUT', `${g}/members/${m.id}`, { can_expenses: true, can_members: true, can_spots: true });
  const exp = (u: U, key: string, more = {}) => ({ title: '晚餐', amount: '30', currency: 'MYR', date: '2026-12-24', payer_id: u.id, users: [o.id, a.id], client_key: key, ...more }), pay = (key: string, more = {}) => ({ kind: 'transfer', amount: '15', currency: 'MYR', date: '2026-12-31', payer_id: a.id, users: [m.id], client_key: key, ...more });
  // 送一张收据照片（只看档头，内容不重要）
  const photo = async (u: U, eid: number, key: string) => { const r = await fetch(`${B}/api${E}/${eid}/photos?key=${key}`, { method: 'POST', headers: { cookie: u.c!, 'content-type': 'image/jpeg' }, body: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 7)]) }); return { s: r.status, j: await r.json() as { photos: number[]; error: string } }; };
  const all = async (u: U) => (await u.ok('GET', g)).expenses as { id: number; kind: string; may_edit: boolean }[], one = async (u: U, id: number) => (await all(u)).find(e => e.id === id)!;
  const { id } = await a.ok('POST', E, exp(a, 'k1')), old = (await a.ok('POST', E, pay('p0'))).id; await a.ok('POST', E, exp(a, 'k0', { currency: 'THB', amount: '80' })); const pic = (await photo(a, id, 'f1')).j.photos[0]!;
  await o.ok('PUT', g + '/about', { about: '慢慢玩' }); const plan = (await o.ok('POST', g + '/plans', { title: '夜市' })).id, spot = (await o.ok('POST', g + '/spots', { name: '酒店', kind: 'meet', lat: 18.7, lng: 98.9 })).id, ward = (await o.ok('POST', g + '/wards', { name: '小宝', guardian_id: a.id })).id;
  await o.ok('POST', g + '/invites', {}); const inv = (await o.ok('GET', g + '/invites'))[0], here = { minutes: 60, lat: 18.7, lng: 98.9, acc: 10 }; await a.ok('PUT', g + '/place', here); await m.ok('PUT', g + '/place', { ...here, minutes: 'using' }); assert.equal((await o.ok('GET', g + '/places')).list.length, 2);
  assert.equal((await a.ok('GET', g)).group.locked_at, null); assert.equal((await one(a, id)).may_edit, true);
  for (const [u, code] of [[a, 403], [m, 403], [x, 404]] as const) await u.no(code, 'PUT', g + '/lock', { on: true });
  await a.listen(); const t = Date.now(); await o.ok('PUT', g + '/lock', { on: true }); await o.ok('PUT', g + '/lock', { on: true }); // 重复按不会多一笔记录
  await wait(150); assert.ok(a.evs.some(e => e.t === 'group' && e.id === G));
  // 正在分享位置的一起停掉，本人的装置也会收到
  assert.deepEqual(a.evs.filter(e => e.t === 'place').map(e => [e.uid, e.place]).sort(), [[a.id, null], [m.id, null]].sort()); a.ws.close(); for (const u of [a, m]) assert.deepEqual(await u.ok('GET', g + '/places'), { list: [], sharing: [] }); await a.ok('POST', '/places', { lat: 1, lng: 1, acc: 1 }); assert.deepEqual((await o.ok('GET', g + '/places')).list, []);
  const at = (await a.ok('GET', g)).group.locked_at; assert.ok(at >= t && at <= Date.now());
  const clean = async () => { const { group, members, expenses } = await o.ok('GET', g); return JSON.stringify([group, members, expenses]); }, before = await clean(), NO = '团主已锁团，现在只能看，不能修改', PAY = '团主已锁团，登记好的还款只有团主可以修改';
  // 团里每一个会改资料的路由都要挡，团主也一样；从程式码里找出来，以后新加的忘了挡也会发现
  const src = fs.readdirSync('worker/routes').map(f => fs.readFileSync('worker/routes/' + f, 'utf8')).join('\n'), found = [...src.matchAll(/\.(post|put|delete)\('(\/groups\/:gid[^']*)'/g)].map(r => [r[1]!.toUpperCase(), r[2]!] as const), still = ['PUT /groups/:gid/lock', 'PUT /groups/:gid/notify', 'DELETE /groups/:gid/place', 'POST /groups/:gid/members/:uid/report', 'DELETE /groups/:gid/members/:uid/report', 'POST /groups/:gid/members/:uid/unmute', 'POST /groups/:gid/expenses', 'PUT /groups/:gid/expenses/:eid', 'DELETE /groups/:gid/expenses/:eid', 'PUT /groups/:gid/expenses/:eid/confirm'];
  assert.deepEqual(still.filter(k => !found.some(f => f.join(' ') === k)), []); const shut = [...found.filter(f => !still.includes(f.join(' '))), ['PUT', '/groups/:gid/members/:uid/review'], ['DELETE', '/groups/:gid/members/:uid/review']] as const; assert.ok(shut.length >= 20, String(shut.length));
  for (const u of [o, m, a]) for (const [method, path] of shut) { const to = path.includes('/wards') ? ward : a.id, r = await u.no(403, method, path.replace(':gid', String(G)).replace(':uid', String(to)).replace(':pid', plan).replace(':sid', spot).replace(':iid', inv.id), method === 'DELETE' ? null : { name: '改了', about: '改了', title: '改了', stars: 5, ratio: 10, map: 'google', end_date: '2026-12-30', rates: { THB: 9 }, kind: 'meet', guardian_id: o.id, to: o.id, ...here }); assert.equal(r.error, NO, method + path); }
  for (const [method, path] of shut) await x.no(404, method, path.replace(':gid', String(G)).replace(/:\w+/g, '1'), method === 'DELETE' ? null : {}); // 外人还是只看到找不到
  // 账目：付款的人、管账目的人、团主，都不能新增、修改、删除、换照片
  for (const u of [a, m, o]) {
    assert.equal((await one(u, id)).may_edit, false);
    for (const [method, url, body] of [['POST', E, exp(u, 'k2' + u.id)], ['PUT', `${E}/${id}`, { ...exp(a, 'k1'), title: '改了', version: 1 }], ['DELETE', `${E}/${id}`], ['DELETE', `${E}/${id}?version=1`], ['DELETE', `${E}/${id}/photos/${pic}`]] as const) assert.equal((await u.no(403, method, url, body)).error, NO, method + url);
    const r = await photo(u, id, 'f2' + u.id); assert.deepEqual([r.s, r.j.error], [403, NO]);
  }
  // 登记好的还款：付出的人、收款的人、管账目的人都不能修改、删除；结算里不用还的也不能登记（规则在下一个测试）
  for (const u of [a, m]) {
    assert.equal((await one(u, old)).may_edit, false);
    for (const [method, url, body] of [['PUT', `${E}/${old}`, pay('p0', { amount: '1', version: 1 })], ['DELETE', `${E}/${old}`]] as const) assert.equal((await u.no(403, method, url, body)).error, PAY);
    assert.equal((await u.no(403, 'POST', E, pay('p1' + u.id))).error, u === a ? '结算里你不用还钱给这个人，请看「最少转账方式」' : '结算里这个人不用还钱给你，请看「最少转账方式」');
  }
  assert.equal((await m.no(403, 'POST', E, pay('p1x', { payer_id: o.id, users: [a.id] }))).error, '团主已锁团，只有团主可以替别人登记还款');
  // 拿着邀请链接也进不来；已经在团里的照样打得开
  for (const k of [inv.link_token, inv.qr_token]) { for (const method of ['GET', 'POST']) assert.equal((await x.no(403, method, '/join/' + k)).error, '团主已锁团，现在不能加入'); assert.equal((await a.ok('GET', '/join/' + k)).joined, true); assert.equal((await a.ok('POST', '/join/' + k)).id, G); }
  assert.equal(await clean(), before);
  // 锁团前就送到的，重送时照样认得
  assert.deepEqual(await a.ok('POST', E, exp(a, 'k1')), { id, dup: true }); assert.deepEqual(await a.ok('POST', E, pay('p0')), { id: old, dup: true }); assert.deepEqual((await photo(a, id, 'f1')).j.photos, [pic]);
  // 团主替别人登记、改、加图、删；不能把还款改成一笔账来绕过去
  const p = (await o.ok('POST', E, pay('p2'))).id; assert.equal((await one(o, p)).may_edit, true); assert.equal((await one(a, p)).may_edit, false); await o.ok('PUT', `${E}/${p}`, pay('p2', { amount: '12', version: 1 })); assert.equal((await photo(o, p, 'f4')).s, 200); await o.ok('PUT', `${E}/${old}`, pay('p0', { amount: '14', version: 1 }));
  await o.ok('PUT', `${E}/${p}`, { ...exp(a, 'zz'), users: [m.id], version: 2 }); assert.deepEqual((await all(a)).map(e => e.kind).sort(), ['expense', 'expense', 'transfer', 'transfer']); await o.ok('DELETE', `${E}/${p}`);
  // 聊天照常：说话、收回、钉选、投票、检举，还有自己的推播设定
  const key = (k: string) => ({ client_key: k }), msg = (await a.ok('POST', R + '/messages', { body: '还能聊', ...key('c1') })).id; await m.ok('POST', R + '/read', { id: msg }); await m.ok('PUT', `${R}/pins/${msg}`, {}); await a.ok('DELETE', `${R}/pins/${msg}`);
  const poll = (await a.ok('POST', R + '/polls', { ask: '下次去哪？', options: ['日本', '台湾'], ends_at: Date.now() + HOUR })).id; await m.ok('PUT', `${R}/polls/${poll}/vote`, { picks: [1] }); await a.ok('PUT', g + '/notify', { chat: 'mention', expense: false }); assert.equal((await a.ok('GET', g)).me.notify_chat, 'mention');
  await a.ok('POST', `${g}/members/${m.id}/report`, { reason: '一直洗版' }); assert.equal((await a.ok('GET', `${g}/members/${m.id}/report`)).mine, true); await a.ok('DELETE', `${g}/members/${m.id}/report`); assert.equal((await a.ok('GET', `${g}/members/${m.id}/reviews`)).can, false);
  // 解锁后全部恢复
  await o.ok('PUT', g + '/lock', { on: false }); assert.equal((await a.ok('GET', `${g}/members/${m.id}/reviews`)).can, true); await a.ok('POST', E, exp(a, 'k3')); await a.ok('POST', E, pay('p3')); await a.ok('PUT', `${E}/${id}`, { ...exp(a, 'k1'), title: '晚餐两桌', version: 1 }); await m.ok('DELETE', `${E}/${id}`); await o.ok('PUT', `${g}/plans/${plan}`, { title: '周日夜市' }); await a.ok('PUT', g + '/place', here); await x.ok('POST', '/join/' + inv.link_token); await x.ok('DELETE', `${g}/members/${x.id}`);
  assert.deepEqual((await acts(o, g, /lock/)).map(v => [v.action, v.actor_id]), [['group.unlock', o.id], ['group.lock', o.id]]); await o.ok('PUT', g + '/lock', { on: 'yes' }); assert.equal((await a.ok('GET', g)).group.locked_at, null); // 只认 true
  // 锁着的团，团员照样可以删掉自己的账号
  await o.ok('PUT', g + '/lock', { on: true }); const { step } = await m.ok('POST', '/me/delete/check', { password: PW }); await m.ok('POST', '/me/delete', { step, login: m.login }); assert.equal((await o.ok('GET', g)).members.find((v: { id: number }) => v.id === m.id).status, 'left');
});

test('锁团后的还款：还钱的人提交、收款的人确认，收款的人直接记录，超过的要还钱的人确认', async () => {
  const [me, hk, xin, hj, kx, jing] = await Promise.all([mk('r1', '你'), mk('r2', 'HK Lye'), mk('r3', '昕儿'), mk('r4', 'HJ Lye'), mk('r5', 'KX'), mk('r6', 'Jing')]) as [U, U, U, U, U, U], { G, g } = await team(me, [hk, xin, hj, kx, jing], { rates: { THB: 8 } }), E = g + '/expenses'; let key = 0;
  const bill = (u: U, amount: string, users: U[], weights: string[]) => u.ok('POST', E, { title: '一起的', amount, currency: 'MYR', date: '2026-12-24', payer_id: u.id, users: users.map(x => x.id), split: 'exact', weights, client_key: 'b' + ++key });
  const pay = (from: U, to: U, amount: string, currency = 'MYR') => ({ kind: 'transfer', amount, currency, date: '2026-12-31', time: '10:00:00', payer_id: from.id, users: [to.id], client_key: 'r' + ++key }), view = async (u: U = me) => await u.ok('GET', g), name = new Map([me, hk, xin, hj, kx, jing].map(u => [u.id, u.login.slice(2)]));
  const plan = async () => (await view()).transfers.map((t: { from: number; to: number; amount: number }) => [name.get(t.from), name.get(t.to), t.amount]), nets = async () => JSON.stringify((await view()).households.map((h: { user_id: number; net: number }) => [h.user_id, h.net])), item = async (id: number, u: U = me) => (await view(u)).expenses.find((e: { id: number }) => e.id === id), ok = (u: U, id: number, on = true) => u.ok('PUT', `${E}/${id}/confirm`, { on });
  await bill(hk, '911.67', [xin, hj, kx, jing], ['308.28', '288.62', '242.54', '72.23']); await bill(me, '143.40', [jing], ['143.40']); await me.ok('PUT', `${g}/members/${xin.id}`, { can_expenses: true });
  const start = [['r3', 'r2', 30828], ['r4', 'r2', 28862], ['r5', 'r2', 24254], ['r6', 'r1', 14340], ['r6', 'r2', 7223]]; assert.deepEqual(await plan(), start); await me.ok('PUT', g + '/lock', { on: true }); assert.deepEqual(await plan(), start); const zero = await nets();
  // Jing 只能还给「你」或 HK；提交后还不算数，也不能替别人登记
  for (const to of [xin, hj, kx]) assert.equal((await jing.no(403, 'POST', E, pay(jing, to, '10'))).error, '结算里你不用还钱给这个人，请看「最少转账方式」');
  assert.equal((await xin.no(403, 'POST', E, pay(kx, hk, '10'))).error, '团主已锁团，只有团主可以替别人登记还款');
  const one = pay(jing, hk, '72.23'), a = await jing.ok('POST', E, one); assert.equal(a.confirm_by, hk.id); assert.deepEqual(await jing.ok('POST', E, one), { id: a.id, dup: true, confirm_by: hk.id }); assert.equal(await nets(), zero); assert.deepEqual(await plan(), start);
  assert.deepEqual([await item(a.id), await item(a.id, jing), await item(a.id, hk), await item(a.id, kx)].map(e => [e.confirm_by, e.may_edit, e.may_photo]), [[hk.id, false, true], [hk.id, false, true], [hk.id, false, true], [hk.id, false, false]]);
  // 同样两个人还有一笔没确认时，谁都不能再登记（同一笔钱会算两次）；还给另一个人不受影响
  for (const [u, p] of [[jing, pay(jing, hk, '1')], [hk, pay(jing, hk, '72.23')], [me, pay(jing, hk, '72.23')]] as const) assert.equal((await u.no(400, 'POST', E, p)).error, '这两个人之间有一笔还款还在等确认，请先处理那一笔');
  const b = await jing.ok('POST', E, pay(jing, me, '143.40')); assert.equal(b.confirm_by, me.id);
  // 只有收款的人能确认；提交的人、团主、管账目的人都不行。不能修改，只能撤回
  for (const u of [jing, me, xin, kx]) assert.equal((await u.no(403, 'PUT', `${E}/${a.id}/confirm`, { on: true })).error, '这笔还款要由对方确认');
  await jing.no(400, 'PUT', `${E}/${a.id}`, { ...one, amount: '1', version: 1 }); await me.no(400, 'PUT', `${E}/${a.id}`, { ...one, amount: '1', version: 1 }); for (const u of [kx, hk]) assert.equal((await u.no(403, 'DELETE', `${E}/${a.id}`)).error, '只有提交的人可以撤回');
  // 两边都能加转账图；确认后图还在，也还能补，但登记好的内容不能再改
  const photo = async (u: U, eid: number) => { const r = await fetch(`${B}/api${E}/${eid}/photos?key=${++key}`, { method: 'POST', headers: { cookie: u.c!, 'content-type': 'image/jpeg' }, body: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 7)]) }); return r.status; };
  assert.deepEqual([await photo(jing, a.id), await photo(hk, a.id), await photo(kx, a.id), await photo(xin, a.id)], [200, 200, 403, 403]); const [p1] = (await item(a.id)).photos; await jing.ok('DELETE', `${E}/${a.id}/photos/${p1}`);
  await ok(hk, a.id); await ok(hk, a.id); await hk.no(409, 'PUT', `${E}/${a.id}/confirm`, { on: false }); assert.deepEqual(await plan(), start.slice(0, 4)); const done = await item(a.id, jing); assert.deepEqual([done.confirm_by, done.photos.length, done.may_edit, done.may_photo], [null, 1, false, true]); assert.equal(await photo(hk, a.id), 200); assert.equal(await photo(xin, a.id), 403);
  for (const u of [jing, hk]) { await u.no(403, 'DELETE', `${E}/${a.id}`); await u.no(403, 'DELETE', `${E}/${a.id}/photos/${done.photos[0]}`); }
  // 没有收到：退回后不算，可以重新提交；自己也可以撤回
  await ok(me, b.id, false); assert.equal(await item(b.id), undefined); assert.deepEqual(await plan(), start.slice(0, 4)); await me.no(404, 'PUT', `${E}/${b.id}/confirm`, { on: true }); const b2 = await jing.ok('POST', E, pay(jing, me, '143.40')); await jing.ok('DELETE', `${E}/${b2.id}`); const b3 = await jing.ok('POST', E, pay(jing, me, '143.40')); await me.ok('DELETE', `${E}/${b3.id}`);
  // KX 先还一部分，HK 直接记录：马上算数，其他人要还给谁不会跟着变
  assert.equal((await hk.ok('POST', E, pay(kx, hk, '100'))).confirm_by, undefined); assert.deepEqual(await plan(), [['r3', 'r2', 30828], ['r4', 'r2', 28862], ['r5', 'r2', 14254], ['r6', 'r1', 14340]]);
  assert.equal((await hk.no(403, 'POST', E, pay(me, hk, '5'))).error, '结算里这个人不用还钱给你，请看「最少转账方式」');
  // 多记一分钱也要 KX 确认；KX 说金额不对就退回；刚好的直接算数
  const c = await hk.ok('POST', E, pay(kx, hk, '142.55')); assert.equal(c.confirm_by, kx.id); await hk.no(403, 'PUT', `${E}/${c.id}/confirm`, { on: true }); await ok(kx, c.id, false); const c2 = await hk.ok('POST', E, pay(kx, hk, '1140.32', 'THB')); assert.equal(c2.confirm_by, undefined); assert.deepEqual(await plan(), [['r3', 'r2', 30828], ['r4', 'r2', 28862], ['r6', 'r1', 14340]]);
  // 多给的，确认后由收到的人退回去，其他人要还给谁都不变；退了就结清
  const d = await hk.ok('POST', E, pay(hj, hk, '300')); assert.equal(d.confirm_by, hj.id); await ok(hj, d.id); assert.deepEqual(await plan(), [['r3', 'r2', 30828], ['r6', 'r1', 14340], ['r2', 'r4', 1138]]);
  const d2 = await hk.ok('POST', E, pay(hk, hj, '11.38')); assert.equal(d2.confirm_by, hj.id); await ok(hj, d2.id); assert.deepEqual(await plan(), [['r3', 'r2', 30828], ['r6', 'r1', 14340]]);
  // 团主替别人登记直接算数；自己收款超过的一样要对方确认
  assert.equal((await me.ok('POST', E, pay(xin, hk, '296.90'))).confirm_by, undefined); const e = await me.ok('POST', E, pay(jing, me, '150')); assert.equal(e.confirm_by, jing.id);
  // 解锁后，还没确认的照样可以处理；解锁后登记的照旧，不用确认
  await me.ok('PUT', g + '/lock', { on: false }); await ok(jing, e.id); const f = await me.ok('POST', E, pay(me, jing, '6.60')); assert.equal(f.confirm_by, undefined); assert.equal((await item(f.id, jing)).may_edit, true);
  const log = (await acts(me, g, /^expense\.(ask|confirm|refuse|withdraw)$/)).reverse().map(v => [v.action.slice(8), name.get(v.actor_id)]); assert.deepEqual(log, [['ask', 'r6'], ['ask', 'r6'], ['confirm', 'r2'], ['refuse', 'r1'], ['ask', 'r6'], ['withdraw', 'r6'], ['ask', 'r6'], ['withdraw', 'r1'], ['ask', 'r2'], ['refuse', 'r5'], ['ask', 'r2'], ['confirm', 'r4'], ['ask', 'r2'], ['confirm', 'r4'], ['ask', 'r1'], ['confirm', 'r6']]);
  // 收款的人删掉账号了：没有人能确认，所以不能提交
  await bill(hk, '50', [jing], ['50']); await me.ok('PUT', g + '/lock', { on: true }); const t = (await view()).transfers.find((x: { from: number; to: number }) => x.from === jing.id && x.to === hk.id); assert.ok(t); const { step } = await hk.ok('POST', '/me/delete/check', { password: PW }); await hk.ok('POST', '/me/delete', { step, login: hk.login });
  for (const u of [jing, me]) assert.equal((await u.no(400, 'POST', E, pay(jing, hk, '1'))).error, '名单中有人不在团内'); // 跟没锁团时一样
});
test('锁团后的结算名单：只扣掉已还的，不会换人；怎么还总数都对', () => {
  const T = 1000, bill = (id: number, payer: number, amount: number, users: number[]) => ({ id, kind: 'expense', title: '', place: '', note: '', date: '2026-12-24', time: null, amount, currency: 'MYR', payer_id: payer, users, weights: users.map(() => 1), split: 'equal', version: 1, created_by: payer, created_at: 1, photos: [] }) as Expense;
  const back = (id: number, from: number, to: number, amount: number, confirm_by: number | null = null) => ({ ...bill(id, from, amount, [to]), kind: 'transfer', created_at: T + id, confirm_by }) as Expense, run = (list: Expense[], locked_at: number | null = T) => groupView({ group: { base: 'MYR', rates: {}, locked_at } as unknown as Group, me: { id: 1, owner: true, can_expenses: true } as GroupMe, members: [1, 2, 3, 4, 5, 6].map(id => ({ id, status: 'active', is_ward: 0, guardian_id: null })) as unknown as Member[], expenses: list }).transfers;
  let seed = 7; const rnd = (n: number) => (seed = seed * 16807 % 2147483647) % n;
  for (let k = 0; k < 300; k++) {
    const bills = Array.from({ length: 2 + rnd(6) }, (_, i) => bill(i + 1, 1 + rnd(6), 100 + rnd(90000), [1, 2, 3, 4, 5, 6].filter(() => rnd(3)).concat(1).filter((x, n, l) => l.indexOf(x) === n))), plan = run(bills); assert.deepEqual(plan, run(bills, null)); if (!plan.length) continue;
    const list = [...bills]; let left = plan.map(t => ({ ...t })); // 照名单还，每次还一部分或全部
    for (let n = 0; n < 6; n++) { const t = left[rnd(left.length)]!, v = rnd(2) ? t.amount : 1 + rnd(t.amount); list.push(back(100 + n, t.from, t.to, v)); t.amount -= v; left = left.filter(x => x.amount); assert.deepEqual(run(list), left); if (!left.length) break; }
    assert.deepEqual(run([...list, back(200, 1, 2, 5000, 2)]), left); // 等确认的不算
    if (left.length) { const t = left[rnd(left.length)]!, v = t.amount + 1 + rnd(3000); assert.deepEqual(run([...list, back(250, t.from, t.to, v)]), [...left.filter(x => x !== t), { from: t.to, to: t.from, amount: v - t.amount }]); } // 还多了：收到的人退回去，其他人不变
    list.push(back(300, 1 + rnd(3), 4 + rnd(3), 1 + rnd(50000))); const rest = run(list), net = balances(list, [1, 2, 3, 4, 5, 6], 'MYR', {}).list; for (const b of net) assert.equal(rest.reduce((s, t) => s + (t.from === b.user_id ? t.amount : t.to === b.user_id ? -t.amount : 0), b.net), 0); // 还多了、还给别人：照建议还完，每个人都归零
    assert.equal(new Set(rest.map(t => [t.from, t.to].sort().join('-'))).size, rest.length); // 同一对只有一行，也不会两边互相还
     assert.ok(rest.every(t => t.amount > 0));
  }
});

test('投票：开、投、改、收回、截止、提早结束', async () => {
  const [o, a, b, x] = await Promise.all([mk('p1', 'Cara'), mk('p2', 'Dan'), mk('p3', 'Mei'), mk('p4', 'Out')]), { G, g, R } = await team(o, [a, b]), soon = Date.now() + HOUR, ask = { ask: ' 明天去哪？ ', options: ['大象营', ' 夜市 ', '', '在民宿休息'], ends_at: soon }; for (const u of [a, b]) await u.listen();
  for (const v of [{ ask: '' }, { ask: '字'.repeat(201) }, { options: ['一个'] }, { options: ['', ' ', '一个'] }, { options: ['一样', ' 一样 '] }, { options: Array.from({ length: 11 }, (_, i) => 'x' + i) }, { options: ['字'.repeat(81), 'b'] }, { options: 'ab' }, { options: [1, 2] }, { ends_at: undefined }, { ends_at: null }, { ends_at: 'x' }, { ends_at: Date.now() - 1 }, { ends_at: Date.now() + 367 * 864e5 }, { ends_at: 1.5 + soon }]) await o.no(400, 'POST', R + '/polls', { ...ask, ...v });
  await x.no(404, 'POST', R + '/polls', ask); assert.equal(await n('SELECT count(*) n FROM messages WHERE room=?', 'g:' + G), 0);
  const m: Message = await o.ok('POST', R + '/polls', { ...ask, client_key: 'poll-1' }), V = `${R}/polls/${m.id}/vote`; assert.deepEqual([m.kind, m.body, m.poll], ['poll', '明天去哪？', { options: ['大象营', '夜市', '在民宿休息'].map(text => ({ text, by: [] })), multi: false, ends_at: soon, closed_at: null }]);
  assert.deepEqual((await o.ok('POST', R + '/polls', { ...ask, client_key: 'poll-1' })), m); assert.equal(await n('SELECT count(*) n FROM polls p JOIN messages m ON m.id=p.message_id WHERE m.room=?', 'g:' + G), 1); // 重送不会开两个
  const who = (p: Poll) => p.options.map(v => v.by.map(y => y.name)), see = async (u: U): Promise<Poll> => (await u.ok('GET', R + '/messages')).items.find((v: Message) => v.id === m.id).poll;
  assert.deepEqual(who(await a.ok('PUT', V, { picks: [0] })), [['Dan'], [], []]); assert.deepEqual(who(await b.ok('PUT', V, { picks: [0] })), [['Dan', 'Mei'], [], []]); assert.deepEqual(who(await a.ok('PUT', V, { picks: [1] })), [['Mei'], ['Dan'], []]); assert.deepEqual(who(await b.ok('PUT', V, { picks: [] })), [[], ['Dan'], []]); assert.deepEqual(who(await see(o)), [[], ['Dan'], []]);
  await wait(150); assert.deepEqual(b.evs.filter(e => e.t === 'poll').map(e => [e.id, e.room, who(e.poll)]).at(-1), [m.id, 'g:' + G, [[], ['Dan'], []]]); assert.equal(b.evs.find(e => e.t === 'msg').msg.poll.options.length, 3);
  for (const picks of [[0, 1], [3], [-1], ['0'], [0.5], [null], undefined, 'x']) await a.no(400, 'PUT', V, { picks }); await x.no(404, 'PUT', V, { picks: [0] }); await a.no(404, 'PUT', `${R}/polls/999999/vote`, { picks: [0] }); const text = await a.ok('POST', R + '/messages', { body: '一般的话' }); await a.no(404, 'PUT', `${R}/polls/${text.id}/vote`, { picks: [0] });
  // 别的团拿这个投票的编号来套，一样找不到
  const H = await team(x, []); await x.no(404, 'PUT', `${H.R}/polls/${m.id}/vote`, { picks: [0] }); await x.no(404, 'POST', `${H.R}/polls/${m.id}/end`);
  // 可以选多个
  const many: Message = await a.ok('POST', R + '/polls', { ...ask, ask: '想吃什么', multi: true }), W = `${R}/polls/${many.id}/vote`; assert.deepEqual(who(await b.ok('PUT', W, { picks: [2, 0, 2] })), [['Mei'], [], ['Mei']]); assert.equal(voters(await o.ok('PUT', W, { picks: [0] })), 2);
  // 回复、钉选、首页、推播用的内容
  const re = await b.ok('POST', R + '/messages', { body: '我选夜市', reply_to: m.id }); assert.deepEqual([re.reply.kind, re.reply.body], ['poll', '明天去哪？']); const { pins } = await b.ok('PUT', `${R}/pins/${m.id}`); assert.deepEqual([pins[0].kind, pins[0].body], ['poll', '明天去哪？']);
  // 截止：不能再投，结果还看得到；只有开的人能提早结束
  await b.no(403, 'POST', `${R}/polls/${m.id}/end`); const p: Poll = await o.ok('POST', `${R}/polls/${m.id}/end`); assert.ok(p.closed_at! <= Date.now() && isOver(p, Date.now())); assert.equal((await o.ok('POST', `${R}/polls/${m.id}/end`)).closed_at, p.closed_at); assert.equal((await b.no(400, 'PUT', V, { picks: [0] })).error, '投票已经截止了'); assert.deepEqual(who(await see(b)), [[], ['Dan'], []]);
  await db.run('UPDATE polls SET ends_at=? WHERE message_id=?', Date.now() - 1, many.id); await wait(50); await b.no(400, 'PUT', W, { picks: [1] }); assert.equal((await a.ok('POST', `${R}/polls/${many.id}/end`)).closed_at, null);
  // 被禁言：不能开，但可以投
  const c: Message = await o.ok('POST', R + '/polls', { ...ask, ask: '几点出发' }); await db.run('UPDATE members SET muted_at=1 WHERE group_id=? AND user_id=?', G, a.id); await wait(50); await a.no(403, 'POST', R + '/polls', ask); assert.deepEqual(who(await a.ok('PUT', `${R}/polls/${c.id}/vote`, { picks: [2] })), [[], [], ['Dan']]);
  // 离开团的人：票还算，但不能再改
  await b.ok('PUT', `${R}/polls/${c.id}/vote`, { picks: [2] }); await b.ok('DELETE', `${g}/members/${b.id}`); await b.no(404, 'PUT', `${R}/polls/${c.id}/vote`, { picks: [0] });
  // 删掉讯息：内容和票都不再送出去
  await a.no(403, 'DELETE', `${R}/messages/${c.id}`); await o.ok('DELETE', `${R}/messages/${c.id}`); const gone = (await a.ok('GET', R + '/messages')).items.find((v: Message) => v.id === c.id); assert.deepEqual([gone.deleted, gone.body, gone.poll], [true, '', undefined]); await a.no(404, 'PUT', `${R}/polls/${c.id}/vote`, { picks: [0] }); for (const u of [a, b]) u.ws.close();
  // 私讯不能开
  const D = '/rooms/' + encodeURIComponent('d:' + [o.id, a.id].sort((v, w) => v - w).join(':')); await o.no(400, 'POST', D + '/polls', ask);
  // 保存期限到了，投票跟着讯息一起清掉
  assert.ok(await n('SELECT count(*) n FROM poll_votes') > 0); await db.run('UPDATE messages SET at=? WHERE room=?', Date.parse('2026-12-20T00:00:00+08:00'), 'g:' + G); await expire(job, Date.parse('2030-06-01T03:00:00+08:00')); assert.deepEqual([await n('SELECT count(*) n FROM messages WHERE room=?', 'g:' + G), await n('SELECT count(*) n FROM polls'), await n('SELECT count(*) n FROM poll_votes')], [0, 0, 0]);
});

test('小群的投票：后来才加入的人看不到以前的，也投不了', async () => {
  const [o, a, b, d] = await Promise.all(['c1', 'c2', 'c3', 'c4'].map(k => mk(k))); const { g } = await team(o, [a, b, d]), { id } = await o.ok('POST', '/circles', { users: [a.id, b.id], name: '小群' }), R = '/rooms/' + encodeURIComponent('s:' + id), ask = { ask: '蛋糕口味', options: ['巧克力', '草莓'], ends_at: Date.now() + HOUR };
  const m: Message = await a.ok('POST', R + '/polls', ask); await o.ok('POST', `/circles/${id}/members`, { users: [d.id] }); await d.listen(); await b.ok('PUT', `${R}/polls/${m.id}/vote`, { picks: [1] }); await d.no(404, 'PUT', `${R}/polls/${m.id}/vote`, { picks: [1] }); await d.no(404, 'POST', `${R}/polls/${m.id}/end`);
  await wait(150); assert.deepEqual(d.evs.filter(e => e.t === 'poll'), []); assert.doesNotMatch(JSON.stringify(await d.ok('GET', R + '/messages')), /蛋糕|草莓/); await d.ok('POST', R + '/polls', ask); const me = (await b.ok('GET', '/me')).circles.find((c: { id: number }) => c.id === id); assert.deepEqual([me.kind, me.last], ['poll', '蛋糕口味']); d.ws.close(); void g;
});

test('行程：谁能改、时间线、连到地点', async () => {
  const [o, a, b, x] = await Promise.all(['t1', 't2', 't3', 't4'].map(k => mk(k))), { G, g } = await team(o, [a, b], { start_date: '2026-12-28' }), P = g + '/plans', H = await team(x, []); await o.ok('PUT', `${g}/members/${a.id}`, { can_expenses: false, can_members: false, can_spots: true }); await o.ok('PUT', `${g}/members/${b.id}`, { can_expenses: true, can_members: true, can_spots: false });
  const see = async (u: U): Promise<{ about: string; plans: PlanItem[] }> => (await u.ok('GET', g)).group, ITEM = { title: ' 去大象营 ', day: '2026-12-29', time: '09:30', note: '带泳衣' }; assert.deepEqual([(await see(b)).about, (await see(b)).plans], ['', []]);
  const sid = (await a.ok('POST', g + '/spots', { name: '大象营', kind: 'fun', lat: 18.7, lng: 98.9 }).catch(() => a.ok('POST', g + '/spots', { name: '大象营', kind: 'meet', lat: 18.7, lng: 98.9 }))).id, hid = (await x.ok('POST', H.g + '/spots', { name: '别团的', kind: 'meet', lat: 1, lng: 1 })).id;
  for (const [u, code] of [[b, 403], [x, 404]] as const) { await u.no(code, 'POST', P, ITEM); await u.no(code, 'PUT', g + '/about', { about: 'x' }); }
  for (const v of [{ title: '' }, { title: '字'.repeat(81) }, { note: '字'.repeat(501) }, { day: '2026-02-30' }, { day: 5 }, { time: '24:00' }, { time: '9:30' }, { time: 930 }, { spot_id: hid }, { spot_id: 'x' }, { spot_id: 999999 }]) await a.no(400, 'POST', P, { ...ITEM, ...v });
  await o.ok('PUT', g + '/about', { about: ' 四天三夜，慢慢走。\n主要看大象和夜市。 ' }); await o.ok('PUT', g + '/about', { about: '四天三夜，慢慢走。\n主要看大象和夜市。' }); assert.equal((await see(b)).about, '四天三夜，慢慢走。\n主要看大象和夜市。'); await o.no(400, 'PUT', g + '/about', { about: '字'.repeat(1001) });
  const { id } = await a.ok('POST', P, { ...ITEM, spot_id: sid }), { id: loose } = await o.ok('POST', P, { title: '找一家好吃的咖喱面' }); assert.deepEqual((await see(b)).plans, [{ id, user_id: a.id, day: '2026-12-29', time: '09:30', title: '去大象营', note: '带泳衣', spot_id: sid }, { id: loose, user_id: o.id, day: null, time: null, title: '找一家好吃的咖喱面', note: '', spot_id: null }]);
  // 不分是谁加的都能改；没有改到就不留记录
  await o.ok('PUT', `${P}/${id}`, { ...ITEM, spot_id: sid }); await o.ok('PUT', `${P}/${id}`, { ...ITEM, time: '10:00', spot_id: sid }); await b.no(403, 'PUT', `${P}/${id}`, ITEM); await b.no(403, 'DELETE', `${P}/${id}`); await x.no(404, 'PUT', `${H.g}/plans/${id}`, ITEM); await x.no(404, 'DELETE', `${H.g}/plans/${id}`);
  // 地点被删掉：行程留着，只是不再连到地图；时间线上还看得到原本的名称
  await a.ok('DELETE', `${g}/spots/${sid}`); assert.equal((await see(b)).plans[0].spot_id, null); await a.ok('DELETE', `${P}/${loose}`); await a.no(404, 'DELETE', `${P}/${loose}`); assert.equal((await see(b)).plans.length, 1);
  const l = await acts(b, g, /plan|about/); assert.deepEqual(l.map(v => v.action).reverse(), ['group.about', 'plan.create', 'plan.create', 'plan.update', 'plan.delete']); const u = l.find(v => v.action === 'plan.update')!; assert.deepEqual([u.entity_id, u.data.before.time, u.data.after.time, u.data.after.spot], [id, '09:30', '10:00', '大象营']);
  // 每日备份要包含新的资料表，而且被指到的表要排在前面
  for (const t of ['plans', 'polls', 'poll_votes']) assert.ok(TABLES.includes(t), t); assert.ok(TABLES.indexOf('spots') < TABLES.indexOf('plans') && TABLES.indexOf('messages') < TABLES.indexOf('polls') && TABLES.indexOf('polls') < TABLES.indexOf('poll_votes'));
  // 团里只剩自己又删除账号：行程一起清掉；投过的票留着
  await a.ok('DELETE', `${g}/members/${a.id}`); await b.ok('DELETE', `${g}/members/${b.id}`); const { step } = await o.ok('POST', '/me/delete/check', { password: PW }); await o.ok('POST', '/me/delete', { step, login: o.login }); assert.deepEqual([await n('SELECT count(*) n FROM plans WHERE group_id=?', G), (await db.get<{ about: string }>('SELECT about FROM trip_groups WHERE id=?', G))!.about], [0, '']);
});

test('行程的排法与投票的按法', () => {
  const p = (id: number, day: string | null, time: string | null = null): PlanItem => ({ id, user_id: 1, day, time, title: String(id), note: '', spot_id: null }), T = { start_date: '2026-12-30', end_date: '2027-01-02' }, ids = (g: typeof T, l: PlanItem[]) => byDay(g, l).map(d => [d.day, d.list.map(x => x.id)]);
  assert.deepEqual(tripDays(T), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']); assert.deepEqual([tripDays({ start_date: null, end_date: '2027-01-02' }), tripDays({ start_date: '2026-01-01', end_date: '2026-02-01' }), tripDays({ start_date: '2026-01-01', end_date: '2026-01-31' }).length], [[], [], 31]);
  assert.deepEqual(ids(T, [p(1, '2026-12-31', '18:00'), p(2, '2026-12-31', '09:00'), p(3, '2026-12-31'), p(4, null), p(5, '2027-01-05'), p(6, '2026-12-31', '09:00')]), [['2026-12-30', []], ['2026-12-31', [3, 2, 6, 1]], ['2027-01-01', []], ['2027-01-02', []], ['2027-01-05', [5]], [null, [4]]]);
  const poll = (multi: boolean, by: number[][]): Poll => ({ options: by.map(l => ({ text: 'x', by: l.map(id => ({ id, name: '' })) })), multi, ends_at: 10, closed_at: null }); assert.deepEqual([toggle([0], 1, false), toggle([0], 0, false), toggle([1], 0, true), toggle([0, 1], 0, true)], [[1], [], [0, 1], [1]]); assert.equal(voters(poll(true, [[1, 2], [1]])), 2); assert.deepEqual(picksOf(poll(true, [[1, 2], [1], [2]]), 1), [0, 1]); assert.deepEqual([isOver(poll(false, []), 9), isOver(poll(false, []), 10)], [false, true]);
});
