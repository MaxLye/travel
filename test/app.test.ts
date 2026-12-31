import fs from 'node:fs';
import test from 'node:test';
import { addDays, dayOf, lastDay } from '../shared/keep.ts';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { parseAmount, toBase, split, balances, handOver, households, settle } from '../shared/calc.ts';
import { ROOT } from '../scripts/root.ts';
import { webpSize } from '../worker/webp.ts';
import type { Activity, Balance, Expense, ExpenseCore, ExpenseView, GroupData, GroupItem, Household, Join, Member, Message, Pin, Transfer } from '../shared/types.ts';
import { start, type Call, type Res } from './backend.ts';

// BACKEND=mysql (Node edition) or d1 (Cloudflare edition), with exactly the same steps
const back = await start(process.env.BACKEND || 'd1'), B = back.url, PORT = new URL(B).port;
test.after(() => back.stop());

class U {
  declare id: number; declare c?: string;
  async call(m: string, u: string, body?: object | null, h: Record<string, string> = {}): Promise<Res> {
    const raw = Buffer.isBuffer(body);
    const r = await fetch(B + '/api' + u, { method: m, headers: { cookie: this.c || '', ...h }, body: raw ? body as Buffer : body && JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) this.c = sc.split(';')[0];
    return { s: r.status, j: await r.json() };
  }
  async ok(...a: Call): Promise<any> { const r = await this.call(...a); assert.equal(r.s, 200, JSON.stringify([a, r])); return r.j; }
  async no(code: number, ...a: Call): Promise<void> { const r = await this.call(...a); assert.equal(r.s, code, JSON.stringify([a, r])); }
}
type Who = { id: number }; type Ex = ExpenseCore & { id: number }; type Invite = { id: number; creator_id: number; link_token?: string };
let k = 0;
const mk = async (name: string) => { const u = new U(); await u.ok('POST', '/register', { login: 'user' + ++k, name, password: 'tabi-kaki-1' }); u.id = (await u.ok('GET', '/me')).user.id; return u; };
const exp = (o: string, payer: Who, users: Who[], x: object = {}) => ({ title: 't', amount: o, currency: 'MYR', date: '2026-12-24', payer_id: payer.id, users: users.map(u => u.id), client_key: 'k' + ++k, ...x });

const WEBP = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64');
test('reads the size of a WebP', () => {
  const mk = (t: string, n: number, f: (b: Buffer) => void) => { const b = Buffer.alloc(40); b.write('RIFF', 0, 'latin1'); b.writeUInt32LE(32, 4); b.write('WEBP' + t, 8, 'latin1'); f(b); return b; };
  assert.deepEqual(webpSize(WEBP), { w: 1, h: 1 }); assert.deepEqual(webpSize(mk('VP8X', 0, b => { b.writeUIntLE(1599, 24, 3); b.writeUIntLE(899, 27, 3); })), { w: 1600, h: 900 });
  assert.deepEqual(webpSize(mk('VP8L', 0, b => { b[20] = 0x2f; b.writeUInt32LE(1599 | 899 << 14, 21); })), { w: 1600, h: 900 }); assert.equal(webpSize(mk('ABCD', 0, () => {})), null);
});

test('working out amounts', () => {
  assert.equal(parseAmount('29.64', 'MYR'), 2964); assert.equal(parseAmount('1.005', 'MYR'), null); assert.equal(parseAmount('-5', 'MYR'), null); assert.equal(parseAmount('500', 'JPY'), 500);
  assert.equal(toBase(81500, 'THB', 'MYR', { THB: 8.15 }), 10000); // 815 THB = 100 MYR
  for (let s = 0; s < 9; s++) assert.equal([...split(27790, [1, 2, 3, 4, 5, 6], s).values()].reduce((a, b) => a + b), 27790);
  // Random: balances add up to 0, and everyone is at zero after the suggested repayments
  for (let r = 0; r < 200; r++) {
    const ids = [1, 2, 3, 4, 5, 6, 7], ex = Array.from({ length: 15 }, (_, i) => ({ id: i, kind: 'expense', amount: Math.floor(Math.random() * 99999), currency: i % 2 ? 'THB' : 'MYR', payer_id: 1 + i % 7, users: ids.filter(x => x === 1 || Math.random() < .5) })) as Ex[];
    const rt = { THB: 8.15 }, t = settle(balances(ex, ids, 'MYR', rt).list);
    const after = balances([...ex, ...t.map((x, i) => ({ id: 100 + i, kind: 'transfer', amount: x.amount, currency: 'MYR', payer_id: x.from, users: [x.to] }))] as Ex[], ids, 'MYR', rt);
    assert.ok(after.list.every(x => x.net === 0)); assert.ok(t.length < ids.length);
  }
});

test('ratios, exact amounts and managed members', () => {
  assert.deepEqual([...split(10000, [1, 2, 3], 0, [100, 100, 50]).values()], [4000, 4000, 2000]);
  assert.deepEqual([...split(5000, [3, 1], 0, [3333, 1667]).entries()], [[1, 1667], [3, 3333]]);
  for (let r = 0; r < 300; r++) { const n = 1 + r % 9, u = Array.from({ length: n }, (_, i) => i + 1), T = Math.floor(Math.random() * 1e12); assert.equal([...split(T, u, r, u.map(() => 1 + Math.floor(Math.random() * 1e8))).values()].reduce((a, b) => a + b), T); }
  const b = balances([{ id: 1, kind: 'expense', amount: 9000, currency: 'MYR', payer_id: 1, users: [1, 2, 3], weights: [1, 1, 1] }] as Ex[], [1, 2, 3], 'MYR', {}).list, h = households(b, new Map([[3, 2]]));
  assert.deepEqual(h.map(x => [x.user_id, x.net, x.wards]), [[1, 6000, []], [2, -6000, [3]]]); assert.deepEqual(settle(h), [{ from: 2, to: 1, amount: 6000 }]);
});

test('a managed member becomes a full member', async () => {
  // Working it out: the total stays, the person receiving gets both shares, everyone else differs by leftover units at most
  for (let r = 0; r < 300; r++) {
    const users = [1, 2, 3, 4, 5].filter(() => Math.random() < .7), mode = (['equal', 'ratio', 'exact'] as const)[r % 3]; if (!users.length) continue;
    const weights = users.map(() => mode === 'equal' ? 1 : 1 + Math.floor(Math.random() * 9999)), T = mode === 'exact' ? weights.reduce((a, b) => a + b) : Math.floor(Math.random() * 1e7), e = { id: r, split: mode, users, weights }, n = handOver(e, 3, 5);
    const a = split(T, users, r, weights), b = split(T, n.users, r, n.weights), v = (m: Map<number, number>, u: number) => m.get(u) || 0;
    assert.ok(!n.users.includes(3)); assert.equal([...b.values()].reduce((x, y) => x + y), T); assert.ok(Math.abs(v(b, 5) - v(a, 5) - v(a, 3)) <= 2); for (const u of [1, 2, 4]) assert.ok(Math.abs(v(a, u) - v(b, u)) <= 1);
    if (n.split === 'equal') assert.ok(n.weights.every(w => w === 1));
  }
  const o = await mk('Owner'), g = await mk('Guardian'), n = await mk('Finn'), p = await mk('ordinary member'), out = await mk('Outsider');
  const G = `/groups/${(await o.ok('POST', '/groups', { name: 'Conversion', base: 'MYR', end_date: '2026-12-31', rates: { THB: 8 } })).id}`, G2 = `/groups/${(await o.ok('POST', '/groups', { name: 'Another trip', base: 'MYR', end_date: '2026-12-31', rates: {} })).id}`;
  await o.ok('POST', G + '/invites', {}); const link = (await o.ok('GET', G + '/invites'))[0].link_token; for (const u of [g, p, n]) await u.ok('POST', '/join/' + link);
  const w = (await o.ok('POST', G + '/wards', { name: 'Finn', guardian_id: g.id })).id, w2 = (await o.ok('POST', G + '/wards', { name: 'Junior', guardian_id: g.id })).id, W = { id: w }, add = async (...a: Parameters<typeof exp>) => (await o.ok('POST', G + '/expenses', exp(...a))).id;
  const e1 = await add('90', o, [o, g, W]), e2 = await add('100', o, [o, g, W], { split: 'ratio', weights: ['1', '1', '0.5'] }), e3 = await add('400', o, [o, W], { currency: 'THB', split: 'exact', weights: ['240', '160'] });
  const e4 = await add('80', o, [o, g, W, n]), e5 = await add('10', o, [W, n]), e6 = await add('60', g, [o, p]), e7 = await add('6', g, [W]), e8 = await add('12', o, [{ id: w2 }]);
  await o.ok('POST', G + '/expenses', exp('50', g, [o], { kind: 'transfer' }));
  const C = `${G}/wards/${w}/convert`, was = await o.ok('GET', G), of = (d: GroupData, u: Who) => d.balances.find(b => b.user_id === u.id), net = (d: GroupData, u: Who) => d.households.find(b => b.user_id === u.id)!.net;
  assert.equal(of(was, W)!.owed, 3000 + 2000 + 2000 + 2000 + 500 + 600); assert.equal(net(was, g), 6000 + 600 + 5000 - 3000 - 4000 - 2000 - 10100 - 1200);
  await p.no(403, 'POST', C, { to: n.id }); await out.no(404, 'POST', C, { to: n.id }); for (const to of [out.id, w, w2, 0, 'x', undefined]) await o.no(400, 'POST', C, { to });
  await o.no(404, 'POST', `${G}/wards/${n.id}/convert`, { to: p.id }); await o.no(404, 'POST', `${G2}/wards/${w}/convert`, { to: o.id });
  assert.deepEqual((await o.ok('GET', G)).expenses, was.expenses); // Nothing that was refused changed the data
  const twice = await Promise.all([o.call('POST', C, { to: n.id }), o.call('POST', C, { to: n.id })]); assert.deepEqual(twice.map(r => r.s).sort(), [200, 404]); assert.deepEqual(twice.find(r => r.s === 200)!.j, { ok: true, expenses: 6, amount: 10100 });
  const now = await n.ok('GET', G), get = (id: number) => now.expenses.find((e: ExpenseView) => e.id === id), pick = (e: Expense) => [e.split, e.users, e.weights];
  for (const e of was.expenses) { assert.deepEqual(pick(get(e.id)), pick(handOver(e, w, n.id)), e.id); assert.equal(get(e.id).version, e.version + (e.users.includes(w) ? 1 : 0)); } // The same as what the page showed beforehand
  assert.deepEqual(pick(get(e1)), ['equal', [o.id, g.id, n.id], [1, 1, 1]]); assert.deepEqual(pick(get(e4)), ['ratio', [o.id, g.id, n.id], [100, 100, 200]]); assert.deepEqual(pick(get(e5)), ['equal', [n.id], [1]]);
  assert.equal(of(now, n)!.owed, 10100 + 2500); assert.equal(net(now, n), -12600); assert.equal(net(now, g), net(was, g) + 10100); for (const u of [o, p]) assert.equal(net(now, u), net(was, u));
  assert.equal(now.households.reduce((s: number, h: Household) => s + h.net, 0), 0); assert.equal(now.total, was.total); assert.equal(of(now, W), undefined); assert.ok(now.households.every((h: Household) => !h.wards.includes(w))); assert.equal(get(e1).my_share, 3000);
  const m = now.members.find((x: Member) => x.id === w); assert.deepEqual([m.status, m.guardian_id, m.name], ['merged', n.id, 'Finn']); assert.equal((await o.ok('GET', '/me')).groups.find((x: GroupItem) => G.endsWith('/' + x.id)).members, 5); assert.deepEqual((await o.ok('GET', '/me')).groups.slice(0, 2).map((x: GroupItem) => '/groups/' + x.id), [G2, G]); // Trips created later come first
 
  const a = (await n.ok('GET', G + '/activity')).items[0]; assert.deepEqual([a.action, a.actor_id, a.entity_id, a.data], ['member.ward_convert', o.id, w, { name: 'Finn', to: n.id, guardian_id: g.id, expenses: 6, amount: 10100, currency: 'MYR' }]);
  // An old page cannot overwrite the conversion; they cannot be chosen afterwards; new expenses can be edited as usual
  await o.no(409, 'PUT', `${G}/expenses/${e1}`, { ...exp('90', o, [o, g, W]), split: 'equal', version: 1 }); await o.no(400, 'POST', G + '/expenses', exp('5', o, [W])); await o.no(404, 'PUT', `${G}/wards/${w}`, { name: 'x', guardian_id: g.id }); await o.no(404, 'DELETE', `${G}/members/${w}`);
  await o.ok('PUT', `${G}/expenses/${e4}`, { ...exp('80', o, [o, g, n]), split: 'ratio', weights: ['1', '1', '2'], title: 'Edited', version: 2 });
  // Managed members who were removed can be converted, and so can those without expenses; afterwards the guardian can leave
  await o.no(400, 'DELETE', `${G}/members/${g.id}`); await o.ok('DELETE', `${G}/members/${w2}`); assert.deepEqual(await o.ok('POST', `${G}/wards/${w2}/convert`, { to: p.id }), { ok: true, expenses: 1, amount: 1200 });
  const w3 = (await o.ok('POST', G + '/wards', { name: 'No expenses', guardian_id: g.id })).id; assert.deepEqual(await o.ok('POST', `${G}/wards/${w3}/convert`, { to: g.id }), { ok: true, expenses: 0, amount: 0 });
  await o.ok('DELETE', `${G}/members/${g.id}`); const end = await p.ok('GET', G); assert.equal(end.expenses.find((e: ExpenseView) => e.id === e8).users[0], p.id); assert.equal(end.households.reduce((s: number, h: Household) => s + h.net, 0), 0); assert.ok(e2 && e3 && e6 && e7);
});

test('the whole flow (with data from the original spreadsheet)', async () => {
  const names = ['Amy Tan', 'Ben Lim', 'Cara Ong', 'Jing', 'Dan Goh', 'Eve Koh', 'Finn Goh', 'Gina Ho', 'Hugo Yeo'], m: Record<string, U> = {};
  for (const n of names) m[n] = await mk(n);
  const hx = m['Cara Ong'], hk = m['Gina Ho'], fk = m['Ben Lim'], jing = m.Jing;
  const { id } = await hx.ok('POST', '/groups', { name: 'Thailand', base: 'MYR', rates: { THB: 8.15 }, start_date: '2026-12-25', end_date: '2026-12-27' }), G = `/groups/${id}`;
  const inv = await hx.ok('POST', G + '/invites', {}), i1 = (await hx.ok('GET', G + '/invites'))[0];
  await hk.no(404, 'GET', G);
  await hk.ok('POST', '/join/' + i1.qr_token);
  await hx.ok('PUT', `${G}/members/${hk.id}`, { can_expenses: false, can_members: true });
  await hk.ok('POST', G + '/invites', { label: 'Family' });
  const hkInv = (await hk.ok('GET', G + '/invites')).find((i: Invite) => i.creator_id === hk.id);
  assert.equal((await hk.ok('GET', G + '/invites')).find((i: Invite) => i.creator_id === hx.id).link_token, undefined);
  for (const n of names) if (![hx, hk].includes(m[n])) await m[n].ok('POST', '/join/' + hkInv.link_token);
  let g = await hx.ok('GET', G);
  assert.equal(g.members.length, 9);
  assert.deepEqual(g.members.find((x: Member) => x.id === hk.id).joins.map((j: Join) => [j.inviter_id, j.method]), [[hx.id, 'qr']]);
  assert.deepEqual(g.members.find((x: Member) => x.id === fk.id).joins.map((j: Join) => [j.inviter_id, j.method]), [[hk.id, 'link']]);

  const L = (s: string) => s.split(',').map(n => m[n]);
  await hx.ok('POST', G + '/expenses', exp('29.64', hx, L('Amy Tan,Ben Lim,Dan Goh,Hugo Yeo')));
  await hx.ok('POST', G + '/expenses', exp('41.24', hx, L('Cara Ong,Jing,Eve Koh,Gina Ho')));
  await hx.ok('POST', G + '/expenses', exp('120', hx, L('Dan Goh,Eve Koh,Finn Goh')));
  await hx.ok('POST', G + '/expenses', exp('277.9', hx, L('Amy Tan,Ben Lim,Cara Ong,Jing,Gina Ho,Hugo Yeo')));
  g = await hx.ok('GET', G);
  const sheet: Record<string, number> = { 'Amy Tan': 53.72667, 'Ben Lim': 53.72667, 'Cara Ong': 56.62667, Jing: 56.62667, 'Dan Goh': 47.41, 'Eve Koh': 50.31, 'Finn Goh': 40, 'Gina Ho': 56.62667, 'Hugo Yeo': 53.72667 };
  for (const n of names) assert.ok(Math.abs(g.balances.find((b: Balance) => b.user_id === m[n].id).owed / 100 - sheet[n]) < 0.01, n);
  assert.equal(g.total, 46878); assert.ok(Math.abs(g.balances.find((b: Balance) => b.user_id === hx.id).net / 100 - 412.15333) < 0.01);

  // Permission for expenses
  await jing.no(403, 'POST', G + '/expenses', exp('5', hx, [jing]));
  const own = exp('815', jing, [jing, fk], { currency: 'THB' }), e1 = (await jing.ok('POST', G + '/expenses', own)).id;
  assert.equal((await jing.ok('POST', G + '/expenses', own)).id, e1); // Sending again does not repeat it
  const E = `${G}/expenses/${e1}`;
  await fk.no(403, 'PUT', E, { ...own, version: 1 }); await hk.no(403, 'DELETE', E);
  await jing.no(403, 'PUT', E, { ...own, payer_id: fk.id, version: 1 });
  await jing.ok('PUT', E, { ...own, amount: '1630', version: 1 }); await jing.no(409, 'PUT', E, { ...own, version: 1 });
  await hx.ok('PUT', `${G}/members/${fk.id}`, { can_expenses: true, can_members: false });
  await fk.ok('PUT', E, { ...own, amount: '1630', note: 'x', version: 2 }); await fk.no(403, 'POST', G + '/invites', {}); await fk.no(403, 'PUT', `${G}/members/${jing.id}`, { can_expenses: true });
  await jing.no(400, 'POST', G + '/expenses', exp('5', jing, [])); await jing.no(400, 'POST', G + '/expenses', exp('5', jing, [jing], { currency: 'USD' }));
  await hx.no(400, 'PUT', G, { name: 'Thailand', start_date: '2026-12-25', end_date: '2026-12-27', rates: {} }); for (const end_date of [undefined, '', null, 'x', '2026-12-24']) { assert.match((await hx.call('PUT', G, { name: 'Thailand', start_date: '2026-12-25', end_date, rates: { THB: 8.15 } })).j.error, /end date/i); await hx.no(400, 'POST', '/groups', { name: 'No end date', base: 'MYR', start_date: '2026-12-25', end_date, rates: {} }); } // The end date is required
  for (const [start_date, end_date, s] of [['2026-12-25', '2027-12-25', 200], ['2026-12-25', '2027-12-26', 400], ['2028-02-29', '2029-03-01', 200], ['2028-02-29', '2029-03-02', 400], ['', lastDay('', dayOf(Date.now())), 200], ['', addDays(lastDay('', dayOf(Date.now())), 2), 400], ['', '9999-12-31', 400]]) { const r = await hx.call('PUT', G, { name: 'Thailand', start_date, end_date, rates: { THB: 8.15 } }); assert.equal(r.s, s, `${start_date} ${end_date}`); if (s === 400) { assert.match(r.j.error, /1 year/); await hx.no(400, 'POST', '/groups', { name: 'Too long', base: 'MYR', start_date, end_date, rates: {} }); } } await hx.ok('PUT', G, { name: 'Thailand', start_date: '2026-12-25', end_date: '2026-12-27', rates: { THB: 8.15 } }); // A trip lasts at most a year
  await jing.ok('POST', G + '/expenses', exp('', jing, [jing])); // Amount to be added later
  await jing.ok('POST', G + '/expenses', exp('10', jing, [hx], { kind: 'transfer' })); await jing.no(403, 'POST', G + '/expenses', exp('10', fk, [hx], { kind: 'transfer' }));
  // Managed members
  const hj = m['Dan Goh'];
  await jing.no(403, 'POST', G + '/wards', { name: 'Baby', guardian_id: jing.id });
  const kid = (await hx.ok('POST', G + '/wards', { name: 'Baby', guardian_id: hj.id })).id;
  await hx.no(400, 'POST', G + '/wards', { name: 'x', guardian_id: kid }); await hx.no(400, 'POST', G + '/expenses', { ...exp('5', hx, [hx]), payer_id: kid });
  await hx.no(400, 'POST', G + '/expenses', { ...exp('5', hx, [hx], { kind: 'transfer' }), users: [kid] }); await hx.no(400, 'PUT', `${G}/members/${kid}`, { can_expenses: true });
  await hx.no(403, 'POST', `/rooms/${encodeURIComponent(`d:${Math.min(hx.id, kid)}:${Math.max(hx.id, kid)}`)}/messages`, { body: 'x' }); await hx.no(400, 'DELETE', `${G}/members/${hj.id}`); await hj.no(400, 'DELETE', `${G}/members/${hj.id}`);
  const net = async (u: U) => (await hx.ok('GET', G)).households.find((h: Household) => h.user_id === u.id).net, n0 = await net(hj);
  const rx = { ...exp('100', hx, [hx, hj]), split: 'ratio', weights: ['1', '1', '0.5'] }; rx.users.push(kid);
  const r1 = (await hx.ok('POST', G + '/expenses', rx)).id; assert.equal(await net(hj), n0 - 6000);
  g = await hj.ok('GET', G); assert.equal(g.expenses.find((x: ExpenseView) => x.id === r1).my_share, 6000); assert.ok(!g.transfers.some((t: Transfer) => t.from === kid || t.to === kid));
  await hx.ok('PUT', `${G}/wards/${kid}`, { name: 'Baby', guardian_id: fk.id }); assert.equal(await net(hj), n0 - 4000); await hx.ok('PUT', `${G}/wards/${kid}`, { name: 'Baby', guardian_id: hj.id });
  const R = `${G}/expenses/${r1}`, ex = { ...rx, split: 'exact', weights: ['50', '30.5', '19.5'], version: 1 };
  await hx.no(400, 'PUT', R, { ...ex, weights: ['50', '30', '19'] }); await hx.no(400, 'PUT', R, { ...ex, weights: ['50', '50', '0'] }); await hx.no(400, 'PUT', R, { ...ex, weights: ['100'] }); await hx.no(400, 'PUT', R, { ...ex, split: undefined }); await hx.no(400, 'PUT', R, { ...ex, users: [hx.id, hx.id, kid] });
  await hx.ok('PUT', R, ex); assert.equal(await net(hj), n0 - 5000);
  assert.deepEqual((await hx.ok('GET', `${G}/activity?expense=${r1}`)).items[0].data.after.weights, [5000, 3050, 1950]);
  await hx.ok('DELETE', R); await hx.ok('DELETE', `${G}/members/${kid}`);
  // Receipt photos
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 7)]), J = { 'content-type': 'image/jpeg' }, P = E + '/photos', files = async (want: number) => { for (let i = 0; ; i++) { const { n } = (await back.rows<{ n: number }>('SELECT count(*) n FROM photos'))[0]; if (n === want || i > 20) return n; await new Promise(r => setTimeout(r, 100)); } }; // The test reads the database file from the side, which is sometimes a moment behind
  const yy = m['Amy Tan'], stranger = await mk('Passer-by'), pic = (u: U) => fetch(`${B}/api${P}/${ph}`, { headers: { cookie: u.c! } });
  await yy.no(403, 'POST', P, jpg, J); await jing.no(400, 'POST', P, Buffer.from('<svg onload=alert(1)>'.repeat(20)), J); await jing.no(413, 'POST', P, Buffer.concat([jpg, Buffer.alloc(6e6)]), J);
  const ph = (await jing.ok('POST', P, jpg, J)).photos[0];
  const got = await pic(yy); assert.equal(got.headers.get('content-type'), 'image/jpeg'); assert.deepEqual(Buffer.from(await got.arrayBuffer()), jpg);
  { const w = (await jing.ok('POST', P, WEBP, { 'content-type': 'image/webp' })).photos.at(-1), r = await fetch(`${B}/api${P}/${w}`, { headers: { cookie: yy.c! } }); assert.equal(r.headers.get('content-type'), 'image/webp'); assert.deepEqual(Buffer.from(await r.arrayBuffer()), WEBP); // New ones are stored as WebP, old JPEGs can still be viewed
    const big = Buffer.from(WEBP); big.writeUInt16LE(5000, 26); await jing.no(400, 'POST', P, big, J); await jing.no(400, 'POST', P, WEBP.subarray(0, 29), J); await jing.ok('DELETE', `${P}/${w}`); }
  assert.equal((await pic(stranger)).status, 404); assert.equal((await pic(new U())).status, 401);
  await yy.no(404, 'GET', `${G}/expenses/${e1 - 1}/photos/${ph}`); await yy.no(403, 'DELETE', `${P}/${ph}`);
  for (let i = 0; i < 9; i++) await fk.ok('POST', P, jpg, J);
  await jing.no(400, 'POST', P, jpg, J); assert.equal(await files(10), 10);
  assert.equal((await fk.ok('DELETE', `${P}/${ph}`)).photos.length, 9); assert.equal(await files(9), 9); assert.equal((await back.rows<{ n: number }>('SELECT count(*) n FROM trash'))[0].n, 2); assert.equal((await pic(yy)).status, 404);
  assert.equal((await yy.ok('GET', G)).expenses.find((x: ExpenseView) => x.id === e1).photos.length, 9);
  // Repayments can have photos too: both the payer and the receiver can add them, others can only look
  { const T = `${G}/expenses/${(await jing.ok('POST', G + '/expenses', exp('10', jing, [yy], { kind: 'transfer' }))).id}`, W = { 'content-type': 'image/webp' }, seen = async (u: U) => (await u.ok('GET', G)).expenses.find((x: ExpenseView) => T.endsWith('/' + x.id)).photos.length, other = await mk('Someone else'); await hx.ok('POST', G + '/invites', {}); await other.ok('POST', '/join/' + (await hx.ok('GET', G + '/invites')).sort((p: Invite, q: Invite) => q.id - p.id)[0].link_token);
    await jing.ok('POST', T + '/photos', WEBP, W); const { photos } = await yy.ok('POST', T + '/photos', WEBP, W); assert.equal(photos.length, 2); await other.no(403, 'POST', T + '/photos', WEBP, W); assert.equal(await seen(other), 2); await stranger.no(404, 'POST', T + '/photos', WEBP, W); await other.no(403, 'DELETE', `${T}/photos/${photos[0]}`);
    const last = (await yy.ok('GET', `${G}/activity?expense=${T.split('/').pop()}`)).items[0]; assert.deepEqual([last.action, last.data.after.kind], ['expense.photo_add', 'transfer']); await yy.ok('DELETE', `${T}/photos/${photos[0]}`); assert.equal(await seen(jing), 1); await jing.ok('DELETE', T + '?version=1'); await other.ok('DELETE', `${G}/members/${other.id}`); }
  const ah = (await yy.ok('GET', `${G}/activity?expense=${e1}`)).items; assert.deepEqual([ah[0].action, ah[0].actor_id, ah[1].action], ['expense.photo_remove', fk.id, 'expense.photo_add']);
  await jing.ok('DELETE', E); await jing.no(404, 'DELETE', E);
  const h = (await jing.ok('GET', `${G}/activity?expense=${e1}`)).items.filter((a: Activity) => !a.action.includes('photo'));
  assert.deepEqual(h.map((a: Activity) => [a.action, a.actor_id]), [['expense.delete', jing.id], ['expense.update', fk.id], ['expense.update', jing.id], ['expense.create', jing.id]]);
  assert.equal(h[2].data.before.amount, 81500); assert.equal(h[2].data.after.amount, 163000);
  for (const q of ['DELETE FROM activity', "UPDATE joins SET method='x'"]) await assert.rejects(back.rows(q), /append-only/);

  // Chat
  const out = await mk('stranger '), room = encodeURIComponent('g:' + id), ws = new WebSocket(`ws://127.0.0.1:${PORT}/api/ws`, { headers: { cookie: fk.c } }), evs: any[] = [];
  await new Promise(r => ws.once('open', r)); ws.on('message', d => evs.push(JSON.parse(String(d))));
  await jing.ok('POST', `/rooms/${room}/messages`, { body: 'Hi everyone' }); await out.no(404, 'GET', `/rooms/${room}/messages`);
  const v = await jing.ok('POST', `/rooms/${room}/voice?sec=3`, Buffer.from('abc'), { 'content-type': 'audio/webm' });
  await out.no(404, 'GET', '/voice/' + v.id); assert.equal((await fetch(`${B}/api/voice/${v.id}`, { headers: { cookie: fk.c! } })).status, 200);
  await jing.no(400, 'POST', `/rooms/${room}/voice`, Buffer.from('<html>'), { 'content-type': 'text/html' });
  const dm = encodeURIComponent(`d:${Math.min(jing.id, fk.id)}:${Math.max(jing.id, fk.id)}`);
  await jing.ok('POST', `/rooms/${dm}/messages`, { body: 'Direct messages' }); await hx.no(404, 'GET', `/rooms/${dm}/messages`); await out.no(403, 'POST', `/rooms/${encodeURIComponent(`d:${Math.min(out.id, fk.id)}:${Math.max(out.id, fk.id)}`)}/messages`, { body: 'x' });
  await new Promise(r => setTimeout(r, 100)); assert.equal(evs.filter(e => e.t === 'msg').length, 3); ws.close();
  assert.equal((await fk.ok('GET', '/me')).groups[0].unread, 2);
  // Photos: only WebP, and only visible to people in the conversation
  const W = { 'content-type': 'image/webp' }, im = await jing.ok('POST', `/rooms/${dm}/image`, WEBP, W); assert.deepEqual([im.kind, im.w, im.h, im.body, im.file], ['image', 1, 1, '', undefined]);
  const webp = await fetch(`${B}/api/image/${im.id}`, { headers: { cookie: fk.c! } }); assert.equal(webp.headers.get('content-type'), 'image/webp'); assert.deepEqual(Buffer.from(await webp.arrayBuffer()), WEBP);
  await out.no(404, 'GET', '/image/' + im.id); await hx.no(404, 'GET', '/image/' + im.id); await new U().no(401, 'GET', '/image/' + im.id); await fk.no(404, 'GET', '/image/' + v.id); await fk.no(404, 'GET', '/voice/' + im.id); await out.no(404, 'POST', `/rooms/${room}/image`, WEBP, W);
  for (const bad of [Buffer.from([0xff, 0xd8, 0xff, ...Array(200).fill(1)]), Buffer.from('<html>'), Buffer.alloc(0), WEBP.subarray(0, 29), Buffer.concat([WEBP.subarray(0, 23), Buffer.alloc(20)])]) await jing.no(400, 'POST', `/rooms/${dm}/image`, bad, W);
  await jing.no(413, 'POST', `/rooms/${dm}/image`, Buffer.alloc(7e6), W);
  const last = async (lang: string) => (await fk.call('GET', '/me', undefined, { 'x-lang': lang })).j.dms[0].last; assert.equal(await last('zh-cn'), '图片'); assert.equal(await last('en'), 'Photo');
  const seen = (await fk.ok('GET', `/rooms/${dm}/messages`)).items.at(-1); assert.deepEqual([seen.id, seen.kind, seen.w, seen.h], [im.id, 'image', 1, 1]);

  // After someone is removed, their invitations stop working; links also stop when the inviter loses the permission
  await hk.ok('DELETE', `${G}/members/${jing.id}`); await jing.no(404, 'GET', G); await jing.no(404, 'POST', '/join/' + hkInv.link_token); await hk.no(403, 'DELETE', `${G}/members/${fk.id}`);
  await hx.ok('PUT', `${G}/members/${hk.id}`, { can_expenses: false, can_members: false }); await out.no(404, 'POST', '/join/' + hkInv.link_token);
  await out.no(404, 'GET', '/join/' + i1.link_token); await hx.no(404, 'DELETE', `${G}/invites/${inv.id}`); // Already turned off when they were removed
  const nid = (await hx.ok('POST', G + '/invites', {})).id, ni = (await hx.ok('GET', G + '/invites')).find((i: Invite) => i.id === nid); await out.ok('GET', '/join/' + ni.link_token); await hx.ok('DELETE', `${G}/invites/${nid}`); await out.no(404, 'GET', '/join/' + ni.link_token);
  // Theme colour
  await jing.ok('PUT', '/me/theme', { theme: '#A83A62' }); assert.equal((await jing.ok('GET', '/me')).user.theme, '#a83a62'); assert.equal((await fk.ok('GET', '/me')).user.theme, null);
  for (const x of ['red', '#fff', '#12345g', 'url(x)', 5]) await jing.no(400, 'PUT', '/me/theme', { theme: x });
  await jing.ok('PUT', '/me/theme', { theme: null });
  assert.equal((await jing.ok('GET', '/me')).user.clock, 24); await jing.ok('PUT', '/me/clock', { clock: 12 }); assert.equal((await jing.ok('GET', '/me')).user.clock, 12); assert.equal((await fk.ok('GET', '/me')).user.clock, 24); // Each person has their own
  for (const clock of ['12', 13, null, undefined, [12]]) await jing.no(400, 'PUT', '/me/clock', { clock }); await jing.ok('PUT', '/me/clock', { clock: 24 }); assert.equal((await jing.ok('GET', '/me')).user.clock, 24);
  // Page files and security headers
  const home = await fetch(B + '/g/1/chat'); assert.match(await home.text(), /id="?app"?/); assert.match(home.headers.get('content-security-policy')!, /script-src 'self' 'wasm-unsafe-eval';/); assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
  for (const x of ['/assets/none.js', '/none.png']) { const r = await fetch(B + x); assert.equal(r.status, 404); assert.doesNotMatch(r.headers.get('cache-control') || '', /immutable|max-age=[1-9]/); } // A script that cannot be found must not return the home page, let alone be stored
  // Sent at the same time: no duplicate accounts, no expense recorded twice, no more photos than allowed, and only one succeeds in a version conflict
  const regs = await Promise.all(Array.from({ length: 5 }, () => new U().call('POST', '/register', { login: 'Same@X.com', name: 'Same', password: 'tabi-kaki-1' }))); assert.deepEqual(regs.map(r => r.s).sort(), [200, 409, 409, 409, 409]);
  await out.no(409, 'POST', '/register', { login: 'same@x.COM', name: 'Same', password: 'tabi-kaki-1' }); await new U().ok('POST', '/login', { login: 'SAME@x.com', password: 'tabi-kaki-1' });
  const twin = exp('12', hx, [hx]), ids = await Promise.all(Array.from({ length: 6 }, () => hx.ok('POST', G + '/expenses', twin))); assert.equal(new Set(ids.map(r => r.id)).size, 1);
  const C = `${G}/expenses/${ids[0].id}`; const ups = await Promise.all(['1', '2', '3', '4'].map(v => hx.call('PUT', C, { ...twin, amount: v, version: 1 }))); assert.deepEqual(ups.map(r => r.s).sort(), [200, 409, 409, 409]);
  const many = await Promise.all(Array.from({ length: 14 }, () => hx.call('POST', C + '/photos', jpg, J))); assert.equal(many.filter(r => r.s === 200).length, 10);
  await hx.ok('PUT', C, { ...twin, title: '🍜 ก๋วยเตี๋ยว Café 麵', version: 2 }); assert.equal((await hx.ok('GET', G)).expenses.find((x: ExpenseView) => x.id === ids[0].id).title, '🍜 ก๋วยเตี๋ยว Café 麵');
  // Security
  await hx.no(403, 'POST', G + '/invites', {}, { origin: 'https://evil.example' }); await hx.no(400, 'POST', '/push', { endpoint: 'https://127.0.0.1/x', keys: {} });
  for (const p of ['/data/vapid.json', '/..%2fdata/vapid.json', '/server/main.ts', '/worker/app.ts', '/.dev.vars']) { const r = await fetch(B + p); assert.ok(r.status === 404 || /id="?app/.test(await r.text()), p); }
  const bad = new U(); for (let i = 0; i < 10; i++) await bad.no(401, 'POST', '/login', { login: 'user1', password: 'nope' }); await bad.no(429, 'POST', '/login', { login: 'user1', password: 'nope' });
});

test('sending after being offline: the same one is not repeated, and a wrong version is refused', async () => {
  const a = await mk('A'), b = await mk('B'), id = (await a.ok('POST', '/groups', { name: 'Offline trip', base: 'MYR', end_date: '2026-12-31', rates: {} })).id, G = '/groups/' + id; await a.ok('POST', G + '/invites', {}); const t = (await a.ok('GET', G + '/invites'))[0].link_token; await b.ok('POST', '/join/' + t, {});
  const body = exp('30', a, [a, b], { client_key: 'offline-1' }), [r1, r2, r3] = await Promise.all([1, 2, 3].map(() => a.ok('POST', G + '/expenses', body))); assert.ok(r1.id === r2.id && r2.id === r3.id);
  const room = encodeURIComponent('g:' + id), m = await Promise.all([1, 2, 3].map(() => a.ok('POST', `/rooms/${room}/messages`, { body: 'Hello', client_key: 'm1' }))); assert.equal(new Set(m.map(x => x.id)).size, 1); assert.equal(m[1].body, 'Hello'); assert.equal(m[1].sender_name, 'A');
  const own = await b.ok('POST', `/rooms/${room}/messages`, { body: 'Mine', client_key: 'm1' }); assert.notEqual(own.id, m[0].id); // Keys are only compared with my own
  const W = { 'content-type': 'image/webp' }, i1 = await a.ok('POST', `/rooms/${room}/image?key=i1`, WEBP, W), i2 = await a.ok('POST', `/rooms/${room}/image?key=i1`, WEBP, W); assert.equal(i1.id, i2.id); const n1 = await a.ok('POST', `/rooms/${room}/messages`, { body: 'Hello' }), n2 = await a.ok('POST', `/rooms/${room}/messages`, { body: 'Hello' }); assert.notEqual(n1.id, n2.id);
  assert.equal((await b.ok('GET', `/rooms/${room}/messages`)).items.length, 5); const J = { 'content-type': 'image/jpeg' }, jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200)]);
  for (let i = 0; i < 2; i++) assert.equal((await a.ok('POST', `${G}/expenses/${r1.id}/photos?key=p1`, jpg, J)).photos.length, 1); assert.equal((await a.ok('POST', `${G}/expenses/${r1.id}/photos?key=p2`, jpg, J)).photos.length, 2);
  await a.ok('PUT', `${G}/expenses/${r1.id}`, { ...body, title: 'New name', version: 1 }); await a.no(409, 'PUT', `${G}/expenses/${r1.id}`, { ...body, title: 'Old', version: 1 });
  await a.no(409, 'DELETE', `${G}/expenses/${r1.id}?version=1`); await a.no(409, 'DELETE', `${G}/expenses/${r1.id}?version=x`); await a.ok('DELETE', `${G}/expenses/${r1.id}?version=2`); await a.no(404, 'DELETE', `${G}/expenses/${r1.id}?version=2`);
  await a.no(400, 'POST', `/rooms/${room}/messages`, { body: 'x', client_key: 'k'.repeat(65) });
});

test('language: remembered when signing up, can be changed, and errors follow the language of the page', async () => {
  const a = new U(), en = { 'x-lang': 'en' };
  await a.ok('POST', '/register', { login: 'lang' + ++k, name: 'Lee', password: 'tabi-kaki-1' }, { 'x-lang': 'zh-tw' }); assert.equal((await a.ok('GET', '/me')).user.lang, 'zh-tw');
  // Old codes: understood and stored as the new ones, while pages that have not updated still get the old ones
  for (const [old, now] of [['zh-Hans', 'zh-cn'], ['zh-Hant', 'zh-tw']] as const) { await a.ok('PUT', '/me/lang', { lang: old }, { 'x-lang': old }); assert.deepEqual([(await a.ok('GET', '/me', undefined, { 'x-lang': now })).user.lang, (await a.ok('GET', '/me', undefined, { 'x-lang': old })).user.lang], [now, old]); assert.equal((await a.call('GET', '/groups/999999', undefined, { 'x-lang': old })).j.error, (await a.call('GET', '/groups/999999', undefined, { 'x-lang': now })).j.error); }
  const err = async (want: string, ...x: Call) => assert.equal((await a.call(...x)).j.error, want);
  await err('請填寫團名', 'POST', '/groups', { base: 'MYR', end_date: '2026-12-31', rates: {} }); // Without a language, use the account's
  await err('Please fill in “Trip name”.', 'POST', '/groups', { base: 'MYR', end_date: '2026-12-31', rates: {} }, en); await err('请填写团名', 'POST', '/groups', { base: 'MYR', end_date: '2026-12-31', rates: {} }, { 'x-lang': 'zh-cn' });
  await err('“Trip name” can have at most 60 characters.', 'POST', '/groups', { name: 'x'.repeat(200), base: 'MYR', end_date: '2026-12-31', rates: {} }, en); await err('Not found.', 'GET', '/nowhere', undefined, en);
  await a.ok('PUT', '/me/lang', { lang: 'en' }); assert.equal((await a.ok('GET', '/me')).user.lang, 'en'); await err('Your current password is wrong.', 'PUT', '/me/password', { old: 'x', password: 'tabi-kaki-2' });
  for (const lang of ['fr', '', null, 1, 'constructor', ['en']]) await a.no(400, 'PUT', '/me/lang', { lang }); await new U().no(401, 'PUT', '/me/lang', { lang: 'en' });
  const b = new U(), r = await b.call('POST', '/login', { login: 'nobody', password: 'tabi-kaki-1' }, en); assert.equal(r.j.error, 'Wrong username or password.'); assert.equal((await b.call('POST', '/login', { login: 'nobody', password: 'tabi-kaki-1' }, { 'x-lang': 'xx' })).j.error, 'Wrong username or password.');
  const c = new U(); assert.equal((await c.call('GET', '/me', undefined, { 'x-lang': '' })).j.error, 'Please sign in first.'); await c.ok('POST', '/register', { login: 'lang' + ++k, name: 'Lee', password: 'tabi-kaki-1' }, { 'x-lang': '' }); assert.equal((await c.ok('GET', '/me')).user.lang, 'en', 'English when no language is given');
});

test('nicknames: everyone has their own, only for people in the same trip', async () => {
  const mk = async (n: string) => { const u = new U(); await u.ok('POST', '/register', { login: 'nick-' + n, name: n, password: 'tabi-kaki-1' }); u.id = (await u.ok('GET', '/me')).user.id; return u; }, [a, b, z] = await Promise.all(['na', 'nb', 'nz'].map(mk)), mine = async (u: U) => (await u.ok('GET', '/me')).aliases;
  const G = '/groups/' + (await a.ok('POST', '/groups', { name: 'Hat Yai', base: 'MYR', end_date: '2026-12-31', rates: {} })).id; await a.ok('POST', G + '/invites', {}); await b.ok('POST', '/join/' + (await a.ok('GET', G + '/invites'))[0].link_token); const { id: w } = await a.ok('POST', G + '/wards', { name: 'Baby', guardian_id: a.id });
  assert.deepEqual(await mine(a), {}); const before = await b.ok('GET', G);
  await a.ok('PUT', `/me/aliases/${b.id}`, { name: ' Second Bro ' }); await a.ok('PUT', `/me/aliases/${w}`, { name: 'Tiny' }); await a.ok('PUT', `/me/aliases/${b.id}`, { name: 'Third Bro' }); await b.ok('PUT', `/me/aliases/${a.id}`, { name: 'Boss' });
  assert.deepEqual(await mine(a), { [b.id]: 'Third Bro', [w]: 'Tiny' }); assert.deepEqual(await mine(b), { [a.id]: 'Boss' }); assert.deepEqual(await b.ok('GET', G), before); // Does not change their real name and leaves no record
  assert.equal((await a.ok('GET', G + '/activity?')).items.some((x: Activity) => /Third Bro|Tiny/.test(JSON.stringify(x))), false);
  await a.no(400, 'PUT', `/me/aliases/${a.id}`, { name: 'x' }); await a.no(400, 'PUT', `/me/aliases/${b.id}`, { name: 'x'.repeat(41) }); for (const name of [{ a: 1 }, null, 5, undefined]) await a.no(400, 'PUT', `/me/aliases/${b.id}`, { name }); for (const x of [z.id, 999999, 'abc', '1e999']) await a.no(404, 'PUT', `/me/aliases/${x}`, { name: 'x' }); await z.no(404, 'PUT', `/me/aliases/${a.id}`, { name: 'x' });
  await a.ok('PUT', `/me/aliases/${b.id}`, { name: '  ' }); assert.deepEqual(await mine(a), { [w]: 'Tiny' }); await b.ok('DELETE', `${G}/members/${b.id}`); await a.ok('PUT', `/me/aliases/${b.id}`, { name: 'Gone' }); await b.no(404, 'PUT', `/me/aliases/${a.id}`, { name: 'x' });
});

test('managed members after leaving: without expenses they are no longer under their guardian, with expenses they still are', async () => {
  const mk = async (n: string) => { const u = new U(); await u.ok('POST', '/register', { login: 'gone-' + n, name: n, password: 'tabi-kaki-1' }); u.id = (await u.ok('GET', '/me')).user.id; return u; }, a = await mk('ga');
  const G = '/groups/' + (await a.ok('POST', '/groups', { name: 'Hat Yai', base: 'MYR', end_date: '2026-12-31', rates: {} })).id, ward = async (name: string) => (await a.ok('POST', G + '/wards', { name, guardian_id: a.id })).id, [x, y, z] = [await ward('Same name'), await ward('Same name'), await ward('Stays')], mine = async () => (await a.ok('GET', G)).households.find((h: Household) => h.user_id === a.id);
  const add = (users: number[], amount: string, k: string) => a.ok('POST', G + '/expenses', { title: 'Ticket', amount, currency: 'MYR', date: '2026-12-24', payer_id: a.id, users, client_key: k }); await add([a.id, y, z], '90', 'g1');
  assert.deepEqual((await mine()).wards, [x, y, z]); // Those still in the trip are listed even without expenses
  await a.ok('DELETE', `${G}/members/${x}`); await a.ok('DELETE', `${G}/members/${y}`); const h = await mine(); assert.deepEqual(h.wards, [y, z]); assert.equal(h.owed, 9000); assert.equal(h.net, 0);
  const { id: e, version } = (await a.ok('GET', G)).expenses[0]; await a.ok('DELETE', `${G}/expenses/${e}?version=${version}`); assert.deepEqual((await mine()).wards, [z]); // They disappear once the expense is deleted
});

test('repayments down to the second: stored, not lost when other fields change, and old data without a time still works', async () => {
  const mk = async (n: string) => { const u = new U(); await u.ok('POST', '/register', { login: 'sec-' + n, name: n, password: 'tabi-kaki-1' }); u.id = (await u.ok('GET', '/me')).user.id; return u; }, [a, b] = [await mk('sa'), await mk('sb')];
  const G = '/groups/' + (await a.ok('POST', '/groups', { name: 'Hat Yai', base: 'MYR', end_date: '2026-12-31', rates: {} })).id; await a.ok('POST', G + '/invites', {}); await b.ok('POST', '/join/' + (await a.ok('GET', G + '/invites'))[0].link_token);
  let k = 0; const body = (o = {}) => ({ kind: 'transfer', amount: '10', currency: 'MYR', date: '2026-12-24', payer_id: b.id, users: [a.id], client_key: 's' + ++k, ...o }), get = async (id: number) => (await a.ok('GET', G)).expenses.find((e: ExpenseView) => e.id === id);
  const { id } = await b.ok('POST', G + '/expenses', body({ time: '23:47:05' })), E = `${G}/expenses/${id}`; assert.equal((await get(id)).time, '23:47:05');
  for (const time of ['24:00:00', '23:60:00', '23:47', '1:02:03', 'abc', 5, ['23:47:05'], '23:47:05Z']) await b.no(400, 'POST', G + '/expenses', body({ time }));
  await b.ok('PUT', E, body({ amount: '12', version: 1 })); assert.equal((await get(id)).time, '23:47:05'); // Old pages do not send the time
  await a.ok('PUT', E, body({ amount: '12', time: '08:00:59', version: 2 })); const x = (await a.ok('GET', `${G}/activity?expense=${id}`)).items[0].data; assert.deepEqual([x.before.time, x.after.time], ['23:47:05', '08:00:59']);
  await a.ok('PUT', E, body({ amount: '12', time: '', version: 3 })); assert.equal((await get(id)).time, null);
  const old = await b.ok('POST', G + '/expenses', body()); assert.equal((await get(old.id)).time, null); await b.ok('PUT', `${G}/expenses/${old.id}`, body({ note: 'x', version: 1 })); assert.equal((await get(old.id)).note, 'x');
  const e = await a.ok('POST', G + '/expenses', body({ kind: 'expense', title: 'Dinner', payer_id: a.id, time: '10:00:00' })); assert.equal((await get(e.id)).time, null); // Ordinary expenses have no time
});

test('replying in chat: carries the start of the original, and only within the same conversation', async () => {
  const mk = async (n: string) => { const u = new U(); await u.ok('POST', '/register', { login: 'rep-' + n, name: n, password: 'tabi-kaki-1' }); u.id = (await u.ok('GET', '/me')).user.id; return u; }, [a, b] = [await mk('ra'), await mk('rb')];
  const g = async () => (await a.ok('POST', '/groups', { name: 'Hat Yai', base: 'MYR', end_date: '2026-12-31', rates: {} })).id, G = await g(), G2 = await g(); await a.ok('POST', `/groups/${G}/invites`, {}); await b.ok('POST', '/join/' + (await a.ok('GET', `/groups/${G}/invites`))[0].link_token);
  const room = (id: string) => `/rooms/${encodeURIComponent(id)}`, R = room('g:' + G), dm = room(`d:${Math.min(a.id, b.id)}:${Math.max(a.id, b.id)}`), W = { 'content-type': 'image/webp' }, M = { 'content-type': 'audio/webm' };
  const long = 'Morning'.repeat(300), q = await a.ok('POST', R + '/messages', { body: long }); assert.equal(q.reply, null);
  const want = { id: q.id, sender_id: a.id, sender_name: 'ra', kind: 'text', body: long.slice(0, 200) }, t = await b.ok('POST', R + '/messages', { body: 'Got it', reply_to: q.id, client_key: 'r1' }); assert.deepEqual(t.reply, want); assert.deepEqual((await b.ok('POST', R + '/messages', { body: 'Got it', reply_to: q.id, client_key: 'r1' })), t); // Sending again returns the same message
  const im = await b.ok('POST', `${R}/image?key=r2&reply=${t.id}`, WEBP, W), v = await a.ok('POST', `${R}/voice?sec=2&reply=${im.id}`, Buffer.from('abc'), M); assert.deepEqual([im.reply.body, v.reply.kind, v.reply.sender_name], ['Got it', 'image', 'rb']);
  const { items } = await a.ok('GET', R + '/messages'); assert.deepEqual(items.map((m: Message) => m.reply?.id ?? null), [null, q.id, t.id, im.id]); assert.deepEqual(items[1], t); assert.ok(items.every((m: Message) => !Object.keys(m).some(k => k.startsWith('q_') || k === 'reply_to')));
  // Messages from other conversations cannot be quoted, or their content would leak
  const secret = await a.ok('POST', dm + '/messages', { body: 'Said in private' }), other = await a.ok('POST', room('g:' + G2) + '/messages', { body: 'Another trip too' });
  for (const reply_to of [secret.id, other.id, 999999, -1, 0, 1.5, 'x', '1 OR 1=1', true, {}, [q.id]]) await b.no(400, 'POST', R + '/messages', { body: 'x', reply_to }); for (const id of [secret.id, 'x']) { await b.no(400, 'POST', `${R}/image?reply=${id}`, WEBP, W); await b.no(400, 'POST', `${R}/voice?reply=${id}`, Buffer.from('abc'), M); }
  assert.equal((await b.ok('GET', R + '/messages')).items.length, 4); assert.equal((await b.ok('POST', dm + '/messages', { body: 'OK', reply_to: secret.id })).reply.body, 'Said in private'); assert.equal((await b.ok('POST', R + '/messages', { body: 'Not a reply', reply_to: null })).reply, null);
});

test('letters outside ASCII in a key or invitation code: says what is wrong instead of causing a server error', async () => {
  const a = new U(); await a.ok('POST', '/register', { login: 'uni-a', name: 'Ann', password: 'tabi-kaki-1' }); const G = (await a.ok('POST', '/groups', { name: 'Hat Yai', base: 'MYR', end_date: '2026-12-31', rates: {} })).id, odd = encodeURIComponent('ñandú');
  for (const m of ['GET', 'POST']) await a.no(404, m, '/join/' + odd, m === 'GET' ? undefined : {}); await a.no(400, 'POST', `/rooms/g:${G}/messages`, { body: 'x', client_key: 'ñandú' }); await a.no(400, 'POST', `/rooms/g:${G}/image?key=${odd}`, WEBP, { 'content-type': 'image/webp' }); await a.no(400, 'POST', `/rooms/g:${G}/polls`, { ask: 'x', options: ['a', 'b'], client_key: 'ñandú' });
  await a.no(401, 'POST', '/login', { login: 'Ann', password: 'tabi-kaki-1' });
});
test('page files: every kind is sent with the right type', async () => {
  const want: Record<string, RegExp> = { js: /javascript/, css: /text\/css/, webp: /^image\/webp/, png: /^image\/png/, svg: /^image\/svg/, pdf: /^application\/pdf/, wasm: /^application\/wasm/ }, all = fs.readdirSync(ROOT + '/dist/assets');
  for (const x of new Set(all.map(f => f.split('.').at(-1)!))) { assert.ok(want[x], 'no type written for: ' + x); assert.match((await fetch(`${B}/assets/${all.find(f => f.endsWith('.' + x))}`)).headers.get('content-type')!, want[x]!); }
});
test('pins and mentions: visible to everyone in the conversation, out of reach from others', async () => {
  const mk = async (n: string) => { const u = new U(); await u.ok('POST', '/register', { login: 'pin-' + n, name: n, password: 'tabi-kaki-1' }); u.id = (await u.ok('GET', '/me')).user.id; return u; }, [a, b, x] = [await mk('pa'), await mk('pb'), await mk('px')];
  const G = (await a.ok('POST', '/groups', { name: 'Hat Yai', base: 'MYR', end_date: '2026-12-31', rates: {} })).id; await a.ok('POST', `/groups/${G}/invites`, {}); await b.ok('POST', '/join/' + (await a.ok('GET', `/groups/${G}/invites`))[0].link_token);
  const room = (id: string) => `/rooms/${encodeURIComponent(id)}`, R = room('g:' + G), D = room(`d:${Math.min(a.id, b.id)}:${Math.max(a.id, b.id)}`), say = async (u: U, r: string, body: string) => (await u.ok('POST', r + '/messages', { body })).id, pins = async (u: U, r = R): Promise<Pin[]> => (await u.ok('GET', r + '/messages')).pins;
  assert.deepEqual(await pins(a), []); const m1 = await say(a, R, 'Hotel address'), m2 = await say(b, R, 'Meeting time'), img = (await b.ok('POST', R + '/image', WEBP, { 'content-type': 'image/webp' })).id, dm = await say(a, D, 'Said in private');
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/api/ws`, { headers: { cookie: b.c } }), evs: any[] = []; await new Promise(r => ws.once('open', r)); ws.on('message', d => evs.push(JSON.parse(String(d))));
  const one = (await b.ok('PUT', `${R}/pins/${m1}`)).pins; assert.equal(one.length, 1); assert.deepEqual([one[0].id, one[0].body, one[0].sender_name, one[0].by_id, one[0].by_name], [m1, 'Hotel address', 'pa', b.id, 'pb']); assert.ok(!('room' in one[0]) && !('file' in one[0]));
  await new Promise(r => setTimeout(r, 10)); await a.ok('PUT', `${R}/pins/${img}`); await a.ok('PUT', `${R}/pins/${m1}`); // Already pinned ones stay as they are
  assert.deepEqual((await pins(b)).map(m => [m.id, m.kind, m.by_id]), [[img, 'image', a.id], [m1, 'text', b.id]]); assert.equal((await a.ok('GET', `${R}/messages?before=${m2}`)).pins, undefined);
  await new Promise(r => setTimeout(r, 100)); assert.deepEqual(evs.filter(e => e.t === 'pins').map(e => [e.room, e.pins.length]), [['g:' + G, 1], ['g:' + G, 2], ['g:' + G, 2]]); ws.close();
  // Not from other conversations, not if it does not exist, not for strangers; anyone inside can unpin
  for (const [r, id] of [[R, dm], [D, m1], [R, 999999], [R, 'x'], [R, '-1']]) for (const m of ['PUT', 'DELETE']) await a.no(404, m, `${r}/pins/${id}`); for (const m of ['PUT', 'DELETE']) { await x.no(404, m, `${R}/pins/${m1}`); await x.no(404, m, `${D}/pins/${dm}`); }
  assert.equal((await a.ok('PUT', `${D}/pins/${dm}`)).pins.length, 1); assert.equal((await pins(b, D))[0].body, 'Said in private'); assert.equal((await pins(b)).length, 2);
  assert.deepEqual((await a.ok('DELETE', `${R}/pins/${m1}`)).pins.map((m: Pin) => m.id), [img]); await a.ok('DELETE', `${R}/pins/${m1}`);
  for (let i = 0; i < 19; i++) await a.ok('PUT', `${R}/pins/${await say(i % 2 ? a : b, R, 'No. ' + i)}`); await a.no(400, 'PUT', `${R}/pins/${m1}`); assert.equal((await pins(a)).length, 20);
  // Mentions: the home page shows that someone is looking for me and stops once I have seen it; mentioning only others does not count, and neither do direct messages
  const G1 = async (u: U) => (await u.ok('GET', '/me')).groups.map((g: GroupItem) => [g.unread > 0, !!g.called])[0], last = async (u: U) => u.ok('POST', R + '/read', { id: (await u.ok('GET', R + '/messages')).items.at(-1).id });
  await last(b); await say(a, R, `@{${b.id}0} @{${a.id}} @${b.id} hello`); assert.deepEqual(await G1(b), [true, false]); await say(a, D, `@{${b.id}}`); assert.deepEqual(await G1(b), [true, false]);
  const t = await a.ok('POST', R + '/messages', { body: `@{${b.id}} see you tomorrow` }); assert.equal(t.body, `@{${b.id}} see you tomorrow`); assert.deepEqual(await G1(b), [true, true]); assert.deepEqual(await G1(a), [false, false]); await last(b); assert.deepEqual(await G1(b), [false, false]);
  await say(b, R, '@{all} meet up'); assert.deepEqual(await G1(a), [true, true]); assert.deepEqual(await G1(b), [false, false]);
});
