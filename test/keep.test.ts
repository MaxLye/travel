// Albums, deleting messages, retention, chat notification settings, deleting an account
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import WebSocket from 'ws';
import { addDays, dayOf, daysTo, photosEnd, sentBy, yearsAfter } from '../shared/keep.ts';
import { crc32, zip } from '../src/lib/zip.ts';
import { expire } from '../worker/expire.ts';
import { codeAt, stepOf } from '../worker/totp.ts';
import type { Arg, HubApi } from '../worker/types.ts';
import { makeDb } from '../worker/util.ts';
import type { Activity, Balance, GroupItem, Member, Message, Photo } from '../shared/types.ts';
import { start, type Call, type Res } from './backend.ts';

const kind = process.env.BACKEND || 'd1'; if (process.env.DB_CONFIG_KEEP) process.env.DB_CONFIG = process.env.DB_CONFIG_KEEP;
const back = await start(kind, kind === 'd1' ? 3945 : 3944), B = back.url, db = makeDb(back.db), P = 'tabi-kaki-1'; test.after(() => back.stop());
const WEBP = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64'), W = { 'content-type': 'image/webp' }, OGG = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(300)]);
class U {
  declare id: number; declare login: string; declare c?: string;
  async call(m: string, u: string, body?: object | null, h: Record<string, string> = {}): Promise<Res> { const r = await fetch(B + '/api' + u, { method: m, headers: { cookie: this.c || '', ...h }, body: Buffer.isBuffer(body) ? body as Buffer : body && JSON.stringify(body) }), sc = r.headers.get('set-cookie'); if (sc) this.c = sc.split(';')[0]; return { s: r.status, j: await r.json().catch(() => null) }; }
  async ok(...a: Call): Promise<any> { const r = await this.call(...a); assert.equal(r.s, 200, JSON.stringify([a.slice(0, 2), r])); return r.j; }
  async no(code: number, ...a: Call): Promise<any> { const r = await this.call(...a); assert.equal(r.s, code, JSON.stringify([a.slice(0, 2), r])); return r.j; }
}
const mk = async (login: string, name = login) => { const u = new U(); await u.ok('POST', '/register', { login, name, password: P }); u.id = (await u.ok('GET', '/me')).user.id; u.login = login; return u; };
const team = async (o: U, list: U[], x: object = {}) => { const G = (await o.ok('POST', '/groups', { name: 'Hat Yai', base: 'MYR', end_date: '2026-12-31', rates: {}, ...x })).id; if (list.length) { await o.ok('POST', `/groups/${G}/invites`, {}); const t = (await o.ok('GET', `/groups/${G}/invites`))[0].link_token; for (const u of list) await u.ok('POST', '/join/' + t); } return G; };
const room = (id: string) => `/rooms/${encodeURIComponent(id)}`, dmOf = (a: U, b: U) => `d:${Math.min(a.id, b.id)}:${Math.max(a.id, b.id)}`, hub = { emit: async () => {} } as unknown as HubApi;
const run = (day: string) => expire({ var: { db, hub }, env: {}, executionCtx: { waitUntil() {} } }, Date.parse(day + 'T05:00:00+08:00')); // Pretend it is early morning on that day
const n = async (sql: string, ...a: Arg[]) => (await db.get<{ n: number }>(sql, ...a))!.n;

test('working out dates', () => {
  assert.equal(photosEnd('2026-12-27'), '2027-12-27'); assert.equal(photosEnd('2028-02-29'), '2029-03-01'); assert.equal(yearsAfter('2026-12-27', 3), '2029-12-27'); assert.equal(yearsAfter('2026-12-27', -3), '2023-12-27');
  assert.equal(addDays('2027-01-05', -30), '2026-12-06'); assert.equal(daysTo('2026-12-31', '2027-01-07'), 7); assert.equal(dayOf(Date.parse('2026-12-25T16:30:00Z')), '2026-12-26'); // Already the next day in Malaysia
  // The latest day sent that is due by this date: nothing early or missed around leap years
  for (const [d, want] of [['2027-12-20', '2026-12-20'], ['2028-02-28', '2027-02-28'], ['2028-02-29', '2027-02-28'], ['2028-03-01', '2027-03-01'], ['2029-02-28', '2028-02-28'], ['2029-03-01', '2028-03-01']]) assert.equal(sentBy(d!, { n: 1, unit: 'y' }), want, d);
});
test('zip: names, contents and times are right', async () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
  const files = [['晚餐 1.webp', Buffer.from('abc')], ['b.jpg', crypto.randomBytes(5000)], ['empty.webp', Buffer.alloc(0)]], b = Buffer.from(await (await zip(files.map(([name, x]) => ({ name, blob: new Blob([x]), at: new Date(2026, 11, 25, 13, 4, 6).getTime() })))).arrayBuffer());
  const { execFileSync } = await import('node:child_process'), fs = await import('node:fs'), f = `${back.dir}/t.zip`; fs.writeFileSync(f, b);
  const got = JSON.parse(execFileSync('python3', ['-c', 'import zipfile,json,sys,hashlib;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(json.dumps([[i.filename,list(i.date_time),hashlib.sha256(z.read(i)).hexdigest()] for i in z.infolist()]))', f], { encoding: 'utf8' }));
  assert.deepEqual(got, files.map(([name, x]) => [name, [2026, 12, 25, 13, 4, 6], crypto.createHash('sha256').update(x).digest('hex')]));
});

test('albums and deleting my own messages', async () => {
  const [a, b, x] = await Promise.all([mk('ka1', 'Cara'), mk('ka2', 'Dan'), mk('ka3')]), G = await team(a, [b], { end_date: '2026-12-27' }), R = room('g:' + G), D = room(dmOf(a, b)), msgs = async (u: U, r = R) => (await u.ok('GET', r + '/messages')).items;
  const i1 = await a.ok('POST', R + '/image', WEBP, W), t = await a.ok('POST', R + '/messages', { body: 'Passport number A123' }), i2 = await b.ok('POST', R + '/image', WEBP, W), d1 = await a.ok('POST', D + '/image', WEBP, W), v = await a.ok('POST', R + '/voice?sec=1', OGG, { 'content-type': 'audio/ogg' });
  let al = await b.ok('GET', R + '/photos'); assert.deepEqual([al.items.map((m: Photo) => [m.id, m.sender_name, m.w, m.h]), al.more, al.keep, al.soon], [[[i2.id, 'Dan', 1, 1], [i1.id, 'Cara', 1, 1]], false, '2027-12-27', false]); assert.ok(!('file' in al.items[0]));
  assert.deepEqual((await b.ok('GET', `${R}/photos?before=${i2.id}`)).items.map((m: Photo) => m.id), [i1.id]); assert.deepEqual((await b.ok('GET', D + '/photos')).items.map((m: Photo) => m.id), [d1.id]); assert.equal((await b.ok('GET', D + '/photos')).keep, photosEnd(dayOf(d1.at))); await x.no(404, 'GET', R + '/photos'); await x.no(404, 'GET', D + '/photos');
  // Deleting: others cannot, and neither can another room name; afterwards it is nowhere to be seen, but still in the database
  const q = await b.ok('POST', R + '/messages', { body: 'Got it', reply_to: t.id }); await b.ok('PUT', `${R}/pins/${t.id}`); await b.ok('PUT', `${R}/pins/${i1.id}`); const before = (await b.ok('GET', '/me')).groups.find((g: GroupItem) => g.id === G).unread;
  const evs: any[] = [], ws = new WebSocket(B.replace('http', 'ws') + '/api/ws', { headers: { cookie: b.c } }); await new Promise(r => ws.on('open', r)); ws.on('message', (m: unknown) => { m = String(m); if (m !== 'pong') evs.push(JSON.parse(m as string)); });
  await b.no(403, 'DELETE', `${R}/messages/${t.id}`); await x.no(404, 'DELETE', `${R}/messages/${t.id}`); await a.no(404, 'DELETE', `${D}/messages/${t.id}`); await a.no(404, 'DELETE', `${R}/messages/999999`); await a.no(404, 'DELETE', `${R}/messages/x`);
  for (const id of [t.id, t.id, i1.id, v.id]) await a.ok('DELETE', `${R}/messages/${id}`);
  for (const u of [a, b]) { const l: Message[] = await msgs(u), g = (id: number) => l.find(m => m.id === id)!; assert.deepEqual([g(t.id).deleted, g(t.id).body, g(i1.id).deleted, g(v.id).deleted, g(i2.id).deleted], [true, '', true, true, undefined]); assert.deepEqual([g(q.id).reply!.deleted, g(q.id).reply!.body], [true, '']); assert.doesNotMatch(JSON.stringify([l, await u.ok('GET', '/me'), await u.ok('GET', R + '/messages')]), /A123/); }
  for (const p of ['/image/' + i1.id, '/voice/' + v.id]) for (const u of [a, b]) await u.no(404, 'GET', p); assert.deepEqual((await a.ok('GET', R + '/photos')).items.map((m: Photo) => m.id), [i2.id]); assert.deepEqual((await a.ok('GET', R + '/messages')).pins, []);
  await b.no(400, 'POST', R + '/messages', { body: 'x', reply_to: t.id }); await b.no(404, 'PUT', `${R}/pins/${t.id}`); assert.equal((await b.ok('GET', '/me')).groups.find((g: GroupItem) => g.id === G).unread, Math.max(0, before - 3));
  await new Promise(r => setTimeout(r, 150)); ws.close(); assert.deepEqual(evs.filter(e => e.t === 'del'), [t.id, i1.id, v.id].map(id => ({ t: 'del', room: 'g:' + G, id }))); assert.equal(evs.filter(e => e.t === 'pins').at(-1).pins.length, 0);
  const kept = await db.all<{ body: string; file: string | null }>('SELECT body,file FROM messages WHERE id IN (?,?)', t.id, i1.id); assert.ok(kept.some(m => m.body === 'Passport number A123') && kept.some(m => m.file)); assert.equal(await n('SELECT count(*) n FROM trash'), 0);
  const s = await a.ok('POST', D + '/messages', { body: 'Private secret' }); await a.ok('DELETE', `${D}/messages/${s.id}`); const dm = (await b.ok('GET', '/me')).dms[0]; assert.deepEqual([dm.kind, dm.last], ['deleted', 'Message deleted']);
});

test('photos are deleted a year after the trip with notice first; chat only after three years', async () => {
  const [a, b] = await Promise.all([mk('kb1', 'Cara'), mk('kb2', 'Dan')]), G = await team(a, [b], { start_date: '2026-12-25', end_date: '2026-12-27' }), H = await team(a, [], { name: 'No dates' }), R = room('g:' + G), D = room(dmOf(a, b)), g = `/groups/${G}`, key = 'g:' + G; await db.run('UPDATE trip_groups SET end_date=NULL WHERE id=?', H); // A trip from before the date was required
  const img = await a.ok('POST', R + '/image', WEBP, W), say = await b.ok('POST', R + '/messages', { body: 'Looks good', reply_to: img.id }), voice = await a.ok('POST', R + '/voice?sec=1', OGG, { 'content-type': 'audio/ogg' }), free = await a.ok('POST', room('g:' + H) + '/image', WEBP, W), priv = await b.ok('POST', D + '/image', WEBP, W); await db.run('UPDATE messages SET at=? WHERE room<>?', Date.parse('2027-06-01T12:00:00+08:00'), key); // Move other chats (including those left by earlier tests) to the end, so today's date does not mix them in
  await a.ok('PUT', `${R}/pins/${img.id}`); const eid = (await a.ok('POST', g + '/expenses', { title: 'Dinner', amount: '30', currency: 'MYR', date: '2026-12-25', payer_id: a.id, users: [a.id, b.id], client_key: 'kb' })).id, pid = (await a.ok('POST', `${g}/expenses/${eid}/photos`, WEBP, W)).photos[0], row = () => db.get<{ base: string; due: string; told: number }>('SELECT base,due,told FROM photo_expiry WHERE room=?', key);
  assert.deepEqual([(await a.ok('GET', g)).group.photos_until, (await a.ok('GET', g)).group.photos_soon], ['2027-12-27', false]);
  await run('2027-11-26'); assert.equal(await row(), null); // 31 days left
  await run('2027-11-27'); assert.deepEqual({ ...await row() }, { base: '2026-12-27', due: '2027-12-27', told: 30 }); assert.equal((await run('2027-11-28')).told, 0); // Not every day
  assert.equal((await b.ok('GET', '/me')).groups[0].photos_due, '2027-12-27'); assert.deepEqual([(await b.ok('GET', g)).group.photos_soon, (await b.ok('GET', R + '/photos')).soon, (await b.ok('GET', D + '/messages')).peer.photos_due], [true, true, null]); // Direct messages do not depend on a trip and count from the day they were sent
  for (const [day, told] of [['2027-12-19', 30], ['2027-12-20', 7], ['2027-12-26', 1]] as [string, number][]) { await run(day); assert.equal((await row())!.told, told, day); } await a.ok('GET', '/image/' + img.id);
  // The end date moved later: cancel it and give notice again when the time comes
  await a.ok('PUT', g, { name: 'Hat Yai', rates: {}, start_date: '2026-12-25', end_date: '2027-01-02' }); assert.equal((await b.ok('GET', g)).group.photos_soon, false); await run('2027-12-27'); assert.deepEqual({ ...await row() }, { base: '2027-01-02', due: '2028-01-26', told: 30 }); await a.ok('GET', '/image/' + img.id);
  await run('2028-01-25'); await a.ok('GET', '/image/' + img.id); const r = await run('2028-01-26'); assert.equal(r.purged, 2); assert.equal(await row(), null);
  await a.no(404, 'GET', '/image/' + img.id); await a.no(404, 'GET', `${g}/expenses/${eid}/photos/${pid}`); await a.ok('GET', '/image/' + free.id); await a.ok('GET', '/image/' + priv.id); assert.deepEqual((await a.ok('GET', g)).expenses[0].photos, []); assert.equal((await a.ok('GET', R + '/photos')).items.length, 0);
  const l = await a.ok('GET', R + '/messages'); assert.deepEqual([l.items.map((m: Message) => [m.id, !!m.gone]), l.items[1].reply.gone, l.pins], [[[img.id, true], [say.id, false], [voice.id, false]], true, []]); await a.no(404, 'PUT', `${R}/pins/${img.id}`); assert.equal((await fetch(`${B}/api/voice/${voice.id}`, { headers: { cookie: a.c! } })).status, 200);
  assert.equal(await n("SELECT count(*) n FROM trash WHERE file LIKE 'chat/%' OR file LIKE 'photos/%'") >= 2, true); const log = (await a.ok('GET', g + '/activity?')).items[0]; assert.deepEqual([log.action, log.data], ['group.photos_expired', { chat: 1, receipts: 1 }]);
  // Those sent afterwards also get 30 days notice
  const late = await a.ok('POST', R + '/image', WEBP, W); await run('2028-02-01'); assert.equal((await row())!.due, '2028-03-02'); await a.ok('GET', '/image/' + late.id);
  // Chat: deleted only when both the trip and the message are three years old; the one deleted by its sender stays until then
  await a.ok('DELETE', `${R}/messages/${voice.id}`); const count = () => n('SELECT count(*) n FROM messages WHERE room=?', key), day = 864e5, set = (id: number, d: string) => db.run('UPDATE messages SET at=? WHERE id=?', Date.parse(d + 'T12:00:00+08:00'), id); for (const [id, d] of [[img.id, '2026-12-25'], [say.id, '2026-12-26'], [voice.id, '2026-12-27'], [late.id, '2028-01-30']]) await set(id, d);
  await run('2030-01-01'); assert.equal(await count(), 4); await run('2030-01-02'); assert.equal(await count(), 1); assert.equal((await a.ok('GET', R + '/messages')).items[0].id, late.id); await run('2031-01-29'); assert.equal(await count(), 1); await run('2031-02-01'); assert.equal(await count(), 0);
  assert.equal((await a.ok('GET', g)).expenses.length, 1); assert.equal(await n("SELECT count(*) n FROM trash WHERE file LIKE 'voice/%'") >= 1, true); assert.equal(await n('SELECT count(*) n FROM messages WHERE room=?', 'g:' + H), 1); void day;
});

test('trip chat notifications: everything, only mentions, off', async () => {
  const [a, b] = await Promise.all([mk('kc1'), mk('kc2')]), G = await team(a, [b]), g = `/groups/${G}`, now = async () => (await b.ok('GET', g)).me.notify_chat; assert.equal(await now(), 'all');
  for (const [v, want] of [['mention', 'mention'], ['off', 'off'], ['all', 'all'], [false, 'mention'], [true, 'all']]) { await b.ok('PUT', g + '/notify', { chat: v, expense: true }); assert.equal(await now(), want); }
  for (const v of ['x', 1, null, undefined, 'constructor']) await b.no(400, 'PUT', g + '/notify', { chat: v, expense: true }); assert.equal((await a.ok('GET', g)).me.notify_chat, 'all');
});

test('deleting my own account: needs the password, the code and the username, and no step can be skipped', async () => {
  const [a, b, c] = await Promise.all([mk('kd1', 'Cara'), mk('kd2', 'Dan'), mk('kd3', 'Eve')]), G = await team(a, [b, c]), S = await team(a, [], { name: 'Alone' }), g = `/groups/${G}`, R = room('g:' + G), check = (x: object = {}) => a.call('POST', '/me/delete/check', { password: P, owners: { [G]: b.id }, ...x });
  await a.ok('POST', g + '/expenses', { title: 'Dinner', amount: '30', currency: 'MYR', date: '2026-12-25', payer_id: a.id, users: [a.id, b.id], client_key: 'kd' }); await a.ok('POST', R + '/messages', { body: 'Goodbye' }); const alone = await a.ok('POST', room('g:' + S) + '/image', WEBP, W), hi = await a.ok('POST', room(dmOf(a, b)) + '/messages', { body: 'Direct messages' });
  await a.ok('PUT', '/me', { name: 'Cara', contacts: [{ type: 'phone', label: '', value: '0123' }] }); await a.ok('PUT', `/me/aliases/${b.id}`, { name: 'Second Bro' }); await a.ok('POST', '/push', { endpoint: 'https://fcm.googleapis.com/fcm/send/kd', keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) } });
  const wid = (await a.ok('POST', g + '/wards', { name: 'Baby', guardian_id: a.id })).id;
  assert.equal((await check({ password: 'wrong' })).s, 403); assert.match((await check()).j.error, /guardian/); await a.ok('PUT', `${g}/wards/${wid}`, { name: 'Baby', guardian_id: b.id });
  for (const owners of [undefined, {}, { [G]: a.id }, { [G]: wid }, { [G]: 999999 }, { [S]: b.id }, 'x', { [G]: 'constructor' }]) assert.equal((await check({ owners })).s, 400, JSON.stringify(owners));
  const { secret } = await a.ok('POST', '/me/2fa/setup', { password: P }), code = (d: number) => codeAt(secret, stepOf(Date.now()) + d); await a.ok('POST', '/me/2fa/enable', { code: code(-1) });
  assert.equal((await check()).s, 400); assert.equal((await check({ code: '000000' })).s, 403); const r = await check({ code: code(0) }); assert.equal(r.s, 200, JSON.stringify(r)); const { step } = r.j, owners = { [G]: b.id }, go = (x?: object) => a.call('POST', '/me/delete', { step, login: 'kd1', owners, ...x });
  // Skipping a step, a typo or someone else's step all fail, and nothing changes
  for (const x of [{ step: undefined }, { step: 'x' }, { login: '' }, { login: 'kd2' }, { login: 'Cara' }, { owners: {} }]) assert.equal((await go(x)).s, 400, JSON.stringify(x)); await b.no(400, 'POST', '/me/delete', { step, login: 'kd2', owners: {} }); assert.equal((await a.ok('GET', '/me')).groups.length, 2);
  const other = new U(), pre = await other.ok('POST', '/login', { login: 'kd1', password: P }); assert.ok(pre.twofa);
  assert.equal((await go()).s, 200); await a.no(401, 'GET', '/me'); a.c = ''; for (const l of ['kd1', 'KD1']) await new U().no(401, 'POST', '/login', { login: l, password: P }); await other.no(400, 'POST', '/login/2fa', { step: pre.step, code: code(1) });
  for (const t of ['contacts', 'push_subs', 'twofa', 'recovery_codes', 'passkeys', 'auth_steps', 'aliases', 'room_reads', 'sessions']) assert.equal(await n(`SELECT count(*) n FROM ${t} WHERE user_id=?`, a.id), 0, t);
  // Other people's expenses, messages and names are still there; the trip has a new owner
  const d = await b.ok('GET', g), m = d.members.find((x: Member) => x.id === a.id); assert.deepEqual([d.me.owner, m.name, m.status, !!m.deleted, m.contacts.length, d.expenses[0].payer_id, d.balances.find((x: Balance) => x.user_id === a.id).net], [true, 'Cara', 'left', true, 0, a.id, 1500]);
  const acts: Activity[] = (await b.ok('GET', g + '/activity?')).items; assert.deepEqual(acts.slice(0, 2).map(x => x.action).sort(), ['group.owner', 'member.leave']); assert.deepEqual(acts.find(x => x.action === 'group.owner')!.data, { from: a.id, to: b.id }); assert.equal((await b.ok('GET', R + '/messages')).items[0].body, 'Goodbye');
  const p = (await b.ok('GET', room(dmOf(a, b)) + '/messages')); assert.deepEqual([p.items[0].id, !!p.peer.deleted, p.peer.can_send, p.peer.name], [hi.id, true, false, 'Cara']); await b.no(403, 'POST', room(dmOf(a, b)) + '/messages', { body: 'x' });
  assert.equal((await db.get<{ file: string | null }>('SELECT file FROM messages WHERE id=?', alone.id))!.file, null); assert.equal((await db.get<{ pass: string }>('SELECT pass FROM users WHERE id=?', a.id))!.pass, '-'); // In a trip with only me, the photos are deleted too
  const again = await mk('kd1', 'New person'); assert.notEqual(again.id, a.id); assert.equal((await again.ok('GET', '/me')).groups.length, 0); // The username can be registered again and has nothing to do with the old one
});
