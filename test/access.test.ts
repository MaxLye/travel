// Tries every route signed out, as a stranger, as someone who left and as the owner of another trip. The list comes straight from the code, so routes added later are tested too
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Hono } from 'hono';
import { app } from '../worker/app.ts';
import { clearSid, readSid, renameSid, startSession } from '../worker/session.ts';
import type { AnyCtx, AppEnv, Ctx, Db } from '../worker/types.ts';
import { ipOf, makeBurst, quota } from '../worker/util.ts';
import { start, type Call, type Res } from './backend.ts';

const kind = process.env.BACKEND || 'd1'; if (process.env.DB_CONFIG_ACCESS) process.env.DB_CONFIG = process.env.DB_CONFIG_ACCESS;
const back = await start(kind, kind === 'd1' ? 3955 : 3954), B = back.url; test.after(() => back.stop());
const WEBP = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64'), JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200)]), OGG = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(300)]);
class U {
  declare id: number; declare c?: string;
  async call(m: string, u: string, body?: object | null, h: Record<string, string> = {}): Promise<Res> { const r = await fetch(B + '/api' + u, { method: m, headers: { cookie: this.c || '', ...h }, body: m === 'GET' ? undefined : Buffer.isBuffer(body) ? body as Buffer : JSON.stringify(body || {}) }), sc = r.headers.get('set-cookie'); if (sc) this.c = sc.split(';')[0]; return { s: r.status, j: await r.json().catch(() => null) }; }
  async ok(...a: Call): Promise<any> { const r = await this.call(...a); assert.equal(r.s, 200, JSON.stringify([a.slice(0, 2), r])); return r.j; }
}
const mk = async (n: string) => { const u = new U(); await u.ok('POST', '/register', { login: 'acc-' + n, name: n, password: 'tabi-kaki-1' }); u.id = (await u.ok('GET', '/me')).user.id; return u; };
// Only these work without signing in; think carefully before adding one
const OPEN = ['POST /register', 'POST /login', 'POST /login/2fa', 'POST /login/renew', 'POST /login/passkey', 'POST /login/passkey/options', 'POST /logout', 'GET /join/:token', 'GET /site', 'POST /pay/stripe'];
const ROUTES = [...new Set(app.routes.filter(r => r.method !== 'ALL').map(r => `${r.method} ${r.path.replace(/^\/api/, '')}`))];

test('every route stops people without permission', async () => {
  const [o, m, x, s] = await Promise.all(['owner', 'member', 'left', 'outsider'].map(mk)), G = (await o.ok('POST', '/groups', { name: 'G', base: 'MYR', end_date: '2026-12-31', rates: {} })).id, H = (await s.ok('POST', '/groups', { name: 'H', base: 'MYR', end_date: '2026-12-31', rates: {} })).id;
  await o.ok('POST', `/groups/${G}/invites`, {}); const inv = (await o.ok('GET', `/groups/${G}/invites`))[0]; for (const u of [m, x]) await u.ok('POST', '/join/' + inv.link_token);
  const exp = { title: 'Dinner', amount: '30', currency: 'MYR', date: '2026-12-24', payer_id: o.id, users: [o.id, m.id, x.id], client_key: 'a1' }, eid = (await o.ok('POST', `/groups/${G}/expenses`, exp)).id, pid = (await o.ok('POST', `/groups/${G}/expenses/${eid}/photos`, JPG, { 'content-type': 'image/jpeg' })).photos[0], wid = (await o.ok('POST', `/groups/${G}/wards`, { name: 'Baby', guardian_id: o.id })).id, sid = (await o.ok('POST', `/groups/${G}/spots`, { name: 'Hotel', kind: 'stay', lat: 7, lng: 100 })).id, plan = (await o.ok('POST', `/groups/${G}/plans`, { title: 'See the elephants' })).id;
  const room = encodeURIComponent('g:' + G), dm = encodeURIComponent('d:' + [o.id, m.id].sort((a, b) => a - b).join(':')), W = { 'content-type': 'image/webp' };
  const img = (await o.ok('POST', `/rooms/${room}/image`, WEBP, W)).id, secret = (await o.ok('POST', `/rooms/${dm}/image`, WEBP, W)).id, voice = (await o.ok('POST', `/rooms/${dm}/voice?sec=1`, OGG, { 'content-type': 'audio/ogg' })).id; await o.ok('POST', `/rooms/${dm}/messages`, { body: 'A quiet word' });
  const cid = (await o.ok('POST', '/circles', { users: [m.id, x.id], name: 'Group' })).id, small = encodeURIComponent('s:' + cid); await o.ok('POST', `/rooms/${small}/messages`, { body: 'Group talk' });
  await x.ok('DELETE', `/groups/${G}/members/${x.id}`); await x.ok('DELETE', `/circles/${cid}/members/${x.id}`); // Leaving the trip does not leave the group, so leave both
  const all = async () => { const g = await o.ok('GET', `/groups/${G}`), a = await o.ok('GET', `/groups/${G}/activity?`), r = await o.ok('GET', `/rooms/${room}/messages`), d = await o.ok('GET', `/rooms/${dm}/messages`), q = await o.ok('GET', `/rooms/${small}/messages`), i = await o.ok('GET', `/groups/${G}/invites`); return JSON.stringify([g, a, r.items, d.items, q.items, i]); }, before = await all();
  // The content all looks fine, so it is the permission that stops it and not the format
  const body = { ...exp, client_key: 'zz', version: 1, name: 'x', guardian_id: s.id, to: s.id, can_expenses: true, can_members: true, can_spots: true, body: 'hi', id: 1, label: '', base: 'MYR', rates: {}, notify_chat: false, notify_expense: false, kind: 'stay', lat: 1, lng: 1, map: 'google', on: true, about: 'x', ask: 'x', options: ['a', 'b'], ends_at: Date.now() + 36e5, picks: [0] };
  const fire = (u: U, r: string, v: Record<string, string | number>) => { const [meth, p] = r.split(' '), url = p.replace(/:(\w+)/g, (_, k) => (v[k] as string) ?? '1'); return p.endsWith('/photos') ? u.call(meth, url, JPG, { 'content-type': 'image/jpeg' }) : p.endsWith('/image') ? u.call(meth, url, WEBP, W) : p.endsWith('/voice') ? u.call(meth, url + '?sec=1', OGG, { 'content-type': 'audio/ogg' }) : u.call(meth, url, body); };
  const V = (r: string) => ({ gid: G, eid, mid: r.includes('/photos/') ? pid : r.includes('/image/') ? img : voice, uid: r.includes('/wards/') ? wid : m.id, iid: inv.id, sid, cid, pid: plan, room, token: inv.link_token, base: 'MYR' });
  const denied = (r: string, who: string, x: Res, codes = [403, 404]) => assert.ok(codes.includes(x.s), `${who} ${r} → ${x.s} ${JSON.stringify(x.j).slice(0, 200)}`);
  assert.ok(ROUTES.length > 40, 'the list of routes is wrong'); let n = 0;
  for (const r of ROUTES) if (!OPEN.includes(r)) { denied(r, 'signed out', await fire(new U(), r, V(r)), [401]); n++; }
  const scoped = ROUTES.filter(r => /:(gid|room|mid|uid|sid|cid)/.test(r));
  for (const r of scoped) for (const [who, u] of [['stranger ', s], ['Left the trip', x]] as const) { denied(r, who, await fire(u, r, V(r))); n++; if (r.includes(':room')) { for (const [w, v] of [['Direct messages', dm], ['Group', small]]) { denied(r, who + w, await fire(u, r, { ...V(r), room: v })); n++; } } }
  for (const [u, id] of [[s, secret], [x, secret]]) denied('direct message photo', 'stranger ', await u.call('GET', `/image/${id}`)); // A photo in a direct message stays hidden even when the id is known
  // The owner of another trip using this trip's ids
  for (const r of scoped.filter(r => r.includes(':gid') && /:(eid|uid|iid|sid|pid)/.test(r))) { denied(r, 'owner of another trip', await fire(s, r, { ...V(r), gid: H }), [400, 403, 404]); n++; }
  // Only I can see my nicknames, not even the trip owner
  await m.ok('PUT', `/me/aliases/${o.id}`, { name: 'Secret nickname' }); assert.equal((await m.ok('GET', '/me')).aliases[o.id], 'Secret nickname'); for (const u of [o, s, x]) assert.doesNotMatch(JSON.stringify(await u.ok('GET', '/me')), /Secret nickname/);
  // What ordinary members cannot do
  for (const [meth, url, b] of [['PUT', `/groups/${G}`, body], ['PUT', `/groups/${G}/members/${m.id}`, body], ['PUT', `/groups/${G}/expenses/${eid}`, body], ['DELETE', `/groups/${G}/expenses/${eid}`], ['DELETE', `/groups/${G}/expenses/${eid}/photos/${pid}`], ['POST', `/groups/${G}/spots`, body], ['PUT', `/groups/${G}/spots/${sid}`, body], ['DELETE', `/groups/${G}/spots/${sid}`], ['PUT', `/groups/${G}/map`, body], ['PUT', `/groups/${G}/lock`, body], ['PUT', `/groups/${G}/about`, body], ['POST', `/groups/${G}/plans`, body], ['PUT', `/groups/${G}/plans/${plan}`, body], ['DELETE', `/groups/${G}/plans/${plan}`], ['GET', `/groups/${G}/invites`], ['POST', `/groups/${G}/invites`], ['DELETE', `/groups/${G}/invites/${inv.id}`], ['POST', `/groups/${G}/wards`, { ...body, guardian_id: m.id }], ['PUT', `/groups/${G}/wards/${wid}`, { ...body, guardian_id: m.id }], ['POST', `/groups/${G}/wards/${wid}/convert`, { to: m.id }], ['DELETE', `/groups/${G}/members/${wid}`], ['DELETE', `/groups/${G}/members/${o.id}`], ['POST', `/groups/${G}/expenses`, body]] as Call[]) { denied(`${meth} ${url}`, 'ordinary member', await m.call(meth, url, b), [400, 403]); n++; }
  assert.equal(await all(), before, 'the data was changed'); console.log(`${n} attempts, all stopped`);
  // Requests from other websites are never accepted, including live connections
  for (const origin of ['https://evil.example', 'null', B.replace('http', 'https') + '.evil.example']) { assert.equal((await o.call('POST', '/groups', { name: 'x', base: 'MYR', end_date: '2026-12-31', rates: {} }, { origin })).s, 403); assert.equal((await o.call('GET', '/ws', null, { origin })).s, 403); }
  assert.equal((await o.call('GET', '/me', null, { 'x-user': String(m.id) })).s, 412); assert.equal((await o.call('GET', '/me', null, { 'x-user': String(o.id) })).s, 200);
});

const until = async (q: string, want: number) => { for (let i = 0; ; i++) { const { n } = (await back.rows<{ n: number }>(q))[0]; if (n === want || i > 20) return n; await new Promise(r => setTimeout(r, 100)); } }; // The test reads the database file from the side, which is sometimes a moment behind
const IP = (ip: string) => ({ 'x-real-ip': ip, 'cf-connecting-ip': ip }), login = (l: string, p: string, ip: string) => new U().call('POST', '/login', { login: l, password: p }, IP(ip)).then(r => r.s);

test('pretending to be someone else’s live connection', async () => {
  const u = await mk('ws1');
  for (const method of ['POST', 'PUT', 'GET']) for (const p of ['/api/ws', '/api/%77s', '/api/ws?x=1']) {
    const r = await new Promise<number | string | undefined>((ok, no) => { const q = http.request(B + p, { method, headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', 'x-uid': String(u.id), 'x-sid': 'x', 'x-exp': '9999999999999' } }); q.on('response', x => { x.resume(); ok(x.statusCode); }); q.on('upgrade', (x, s) => { s.destroy(); ok(101); }); q.on('error', no); q.setTimeout(4000, () => { q.destroy(); ok('no response'); }); q.end(); });
    assert.ok([401, 404, 405].includes(r as number), `${method} ${p} → ${r}`);
  }
});
test('guessing passwords: stopped, without locking the real person out', async () => {
  await mk('victim'); const bad = await Promise.all(Array.from({ length: 11 }, () => login('acc-victim', 'wrong-pass', '203.0.113.7')));
  assert.deepEqual([bad.filter(s => s === 401).length, bad.filter(s => s === 429).length], [10, 1]);
  assert.equal(await login('acc-victim', 'tabi-kaki-1', '203.0.113.7'), 429); assert.equal(await login('acc-victim', 'tabi-kaki-1', '203.0.113.8'), 200); // The real person can still sign in from elsewhere
  const spray = await Promise.all(Array.from({ length: 65 }, (_, i) => login('nobody' + i, 'some-pass', '203.0.113.9'))); assert.equal(spray.filter(s => s === 429).length, 5); // Trying many accounts in turn
  assert.equal(await login('acc-victim', 'tabi-kaki-1', '203.0.113.10'), 200);
  if (kind === 'mysql') { const r = await new U().call('POST', '/login', { login: 'acc-victim', password: 'tabi-kaki-1' }, { 'x-real-ip': '203.0.113.9', 'cf-connecting-ip': '1.2.3.4', 'x-forwarded-for': '1.2.3.4' }); assert.equal(r.s, 429); } // A source address the client wrote itself does not count
  const reg = (l: string, p: string) => new U().call('POST', '/register', { login: l, name: 'x', password: p }).then(r => r.s);
  for (const p of ['password1', 'PassWord123', '12345678', '11111111', 'abcdefgh', 'weakuser1', 'woaini1314']) assert.equal(await reg('weakuser', p), 400, p);
  for (const [l, p] of [['weakuser', 'correct-horse'], ['weakuser2', 'Let’s go to Chiang Mai']]) assert.equal(await reg(l, p), p.length < 8 ? 400 : 200);
});
test('after a password change, devices that were signed out get no notifications', async () => {
  const u = await mk('push'), sub = (i: number) => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/' + i, keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) } }), n = `SELECT count(*) n FROM push_subs WHERE user_id=${u.id}`;
  for (let i = 0; i < 13; i++) await u.ok('POST', '/push', sub(i)); assert.equal(await until(n, 10), 10); // At most 10 per person
  for (const bad of ['https://evil.example/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com:8443/x', 'https://x@evil.example/fcm.googleapis.com']) assert.equal((await u.call('POST', '/push', { ...sub(1), endpoint: bad })).s, 400, bad);
  const { endpoint, keys } = sub(1); for (const odd of [{}, { endpoint }, { keys }, { endpoint: [endpoint], keys }, { endpoint, keys: 'x' }, { endpoint, keys: { ...keys, p256dh: [keys.p256dh] } }, { endpoint, keys: { ...keys, auth: [keys.auth] } }]) assert.equal((await u.call('POST', '/push', odd)).s, 400, JSON.stringify(odd)); // A wrong format is refused properly instead of causing a server error
  // You can only turn off your own; a test at most 5 times a minute, and only when signed in
  const stranger = await mk('push2'); await stranger.ok('POST', '/push/remove', { endpoint: sub(5).endpoint }); assert.equal(await until(n, 10), 10); await u.ok('POST', '/push/remove', { endpoint: sub(5).endpoint }); assert.equal(await until(n, 9), 9); await u.ok('POST', '/push/remove', {}); assert.equal(await until(n, 9), 9);
  for (let i = 0; i < 5; i++) await stranger.ok('POST', '/push/test', {}); assert.equal((await stranger.call('POST', '/push/test', {})).s, 429); await u.ok('POST', '/push/test', {}); assert.equal((await new U().call('POST', '/push/test', {})).s, 401);
  const other = new U(); await other.ok('POST', '/login', { login: 'acc-push', password: 'tabi-kaki-1' }); await u.ok('PUT', '/me/password', { old: 'tabi-kaki-1', password: 'tabi-kaki-2', endpoint: sub(12).endpoint });
  assert.equal((await other.call('GET', '/me')).s, 401); assert.equal(await until(n, 1), 1); assert.equal((await back.rows<{ e: string }>(`SELECT endpoint e FROM push_subs WHERE user_id=${u.id}`))[0].e, sub(12).endpoint);
});
test('removing members, odd room names, rates and files', async () => {
  const [o, m, x] = await Promise.all(['o2', 'm2', 'x2'].map(mk)), G = (await o.ok('POST', '/groups', { name: 'G', base: 'MYR', end_date: '2026-12-31', rates: { THB: 8 } })).id, g = `/groups/${G}`; await o.ok('POST', g + '/invites', {}); const t = (await o.ok('GET', g + '/invites'))[0].link_token; await m.ok('POST', '/join/' + t); await x.ok('POST', '/join/' + t);
  await x.ok('DELETE', `${g}/members/${x.id}`); assert.equal((await x.call('POST', '/join/' + t)).s, 200); // People who left by themselves can come back with the old link
  await o.ok('DELETE', `${g}/members/${x.id}`); for (const u of [x, await mk('x2b')]) assert.equal((await u.call('POST', '/join/' + t)).s, 404); // People who were removed cannot come back, not even with another account
  const [lo, hi] = [o.id, m.id].sort((a, b) => a - b); for (const r of [`g:0${G}`, `g:${G} `, `G:${G}`, `g:${G}:1`, `d:0${lo}:${hi}`, `d:${hi}:${lo}`, `d:${o.id}:${o.id}`]) assert.equal((await o.call('POST', `/rooms/${encodeURIComponent(r)}/messages`, { body: 'x' })).s, 404, r);
  for (const r of [1e-320, 1e-9, 0, -1, 1e300, 'x', null]) assert.equal((await o.call('PUT', g, { name: 'G', end_date: '2026-12-31', rates: { THB: r } })).s, 400, String(r));
  const e = { title: 't', amount: '9999999999', currency: 'THB', date: '2026-12-24', payer_id: o.id, users: [o.id, m.id], client_key: 'big' }; await o.ok('POST', g + '/expenses', e); assert.equal((await o.call('PUT', g, { name: 'G', end_date: '2026-12-31', rates: { THB: 1e-7 } })).s, 400); assert.equal((await o.ok('GET', g)).expenses.length, 1);
  const room = `/rooms/${encodeURIComponent('g:' + G)}`; for (const ct of ['constructor', 'text/html', 'image/svg+xml', '__proto__']) assert.equal((await o.call('POST', room + '/voice?sec=1', OGG, { 'content-type': ct })).s, 400, ct);
  for (const f of ['<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>', '<html><script>alert(1)</script>'.repeat(9)]) for (const p of [room + '/image', `${g}/expenses/1/photos`]) assert.ok([400, 404].includes((await o.call('POST', p, Buffer.from(f), { 'content-type': 'image/webp' })).s));
  await o.ok('PUT', '/me', { name: 'A\u202eB\rBEGIN:VCARD\u0000\u001b[31m', contacts: [] }); assert.equal((await o.ok('GET', '/me')).user.name, 'AB\nBEGIN:VCARD[31m');
  const img = (await o.ok('POST', room + '/image', WEBP, { 'content-type': 'image/webp' })).id, h = (await fetch(`${B}/api/image/${img}`, { headers: { cookie: o.c! } })).headers; assert.deepEqual(['content-type', 'cache-control', 'x-content-type-options', 'cross-origin-resource-policy'].map(k => h.get(k)), ['image/webp', 'no-store', 'nosniff', 'same-origin']); assert.match(h.get('content-security-policy')!, /default-src 'none'/);
  for (const [u, s] of [['/api/me', 401], ['/api/none', 401], ['/api/login', 404]]) { const r = await fetch(B + u); assert.equal(r.status, s); assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); }
});
test('data nobody’s browser would send: refused properly, never a server error', async () => {
  const u = await mk('odd'), other = await mk('odd2'), G = (await u.ok('POST', '/groups', { name: 'G', base: 'MYR', end_date: '2026-12-31', rates: {} })).id, room = encodeURIComponent('g:' + G), E = (await u.ok('POST', `/groups/${G}/expenses`, { title: 'Tea', amount: '3', currency: 'MYR', date: '2026-12-24', payer_id: u.id, users: [u.id], client_key: 'o1' })).id;
  const raw = async (m: string, p: string, body: string) => { const r = await fetch(B + '/api' + p, { method: m, headers: { cookie: u.c! }, body }); assert.ok(r.status < 500, `${m} ${p} ${body} → ${r.status}`); return r.status; };
  // Names every object has: they must not replace what the object does by itself
  for (const v of ['{"toString":1}', '{"valueOf":1,"toString":1}', '{"__proto__":{"admin":1}}', '{"constructor":1}', '[[[]]]', '1e999', '"\\ud800"', '"一"', 'null']) for (const [m, p, k] of [['POST', '/push/remove', 'endpoint'], ['PUT', '/me/password', 'old'], ['PUT', '/me/password', 'endpoint'], ['POST', '/me/passkeys/remove', 'id'], ['POST', '/me/delete', 'step'], ['POST', '/login/2fa', 'step'], ['POST', '/login/passkey', 'response'], ['POST', '/groups', 'rates'], ['PUT', '/groups/' + G, 'rates'], ['POST', `/groups/${G}/wards`, 'guardian_id'], ['POST', `/rooms/${room}/read`, 'id']] as const) await raw(m, p, `{"${k}":${v}}`);
  for (const k of ['toString', 'valueOf', '__proto__', 'constructor']) assert.equal(await raw('POST', '/groups', `{"name":"x","base":"MYR","end_date":"2026-12-31","rates":{"THB":{"${k}":1}}}`), 400); assert.equal(await raw('POST', `/rooms/${room}/read`, '{"id":1e308}'), 400);
  assert.equal((await u.ok('GET', '/me')).user.admin, false); const g = new U(); g.c = other.c; assert.equal(await raw('POST', '/logout', '{"endpoint":"一"}'), 200); assert.equal((await g.call('GET', '/me')).s, 200);
  // Numbers in an address only count the way we write them
  const w = new U(); await w.ok('POST', '/login', { login: 'acc-odd', password: 'tabi-kaki-1' }); await w.ok('GET', '/groups/' + G);
  for (const n of [G + 'e0', '0x' + G.toString(16), '%20' + G, '+' + G, '0' + G, G + '.0', '-1', '0', '9'.repeat(16), 'NaN']) for (const p of ['/groups/' + n, `/groups/${n}/expenses`]) assert.equal((await w.call('GET', p)).s, 404, p);
  assert.equal((await w.call('POST', `/groups/${G}e0/expenses/${E}/photos`, { length: 200 })).s, 404);
});
test('flooding: one address is stopped, everyone else goes on', async () => {
  const u = await mk('busy'), from = (ip: string) => ({ 'x-real-ip': ip, 'cf-connecting-ip': ip });
  // Counted per minute, and a new minute may start in the middle
  let n = 0, stopped = false; while (!stopped && n < 3200) { const r = await Promise.all(Array.from({ length: 50 }, () => u.call('GET', '/site', null, from('198.51.100.1')).then(x => x.s))); n += 50; assert.ok(r.every(s => s === 200 || s === 429)); stopped = r.includes(429); }
  assert.ok(stopped && n > 200, 'stopped after ' + n); assert.equal((await u.call('GET', '/me', null, from('198.51.100.2'))).s, 200);
  // Trying invitation links and made-up sign-ins
  for (const [ip, p, c] of [['198.51.100.3', '/join/abcdefghijklmnopqrstuv', ''], ['198.51.100.4', '/me', 'sid=' + 'x'.repeat(43)]] as const) { const g = new U(); g.c = c; let through = 0; for (let i = 0; i < 7; i++) through += (await Promise.all(Array.from({ length: 50 }, () => g.call('GET', p, null, from(ip))))).filter(r => r.s !== 429).length; assert.equal(through, 300, p); assert.equal((await g.call('GET', p, null, from('198.51.100.5'))).s, c ? 401 : 404); }
  assert.equal((await u.call('GET', '/me', null, from('198.51.100.3'))).s, 200); // Someone signed in on the same network is not affected
  // One live connection must not keep the server busy
  const ws = new WebSocket(B.replace('http', 'ws') + '/api/ws', { headers: { cookie: u.c! } } as unknown as string[]); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  const closed = new Promise<number>(ok => { ws.onclose = e => ok(e.code); }); for (let i = 0; i < 301; i++) ws.send('{"t":"view","room":null}'); assert.equal(await closed, 1008);
});
test('Cloudflare’s own counter: stops when it says so, and the site stays up when it is out of order', async () => {
  const get = async (limit: () => Promise<{ success: boolean }>) => (await app.request('/api/nothing-here', { headers: { 'cf-connecting-ip': '203.0.113.1' } }, { FLOOD: { limit }, DB: { isMysql: true, get: async () => null }, HUB: { idFromName: () => 1, get: () => ({ burst: () => true }) } })).status;
  assert.deepEqual([await get(async () => ({ success: true })), await get(async () => ({ success: false })), await get(() => Promise.reject(new Error('out of order')))], [401, 429, 401]);
});
test('uploads: a limit per person and per address', async () => {
  const used = new Map<string, number>(), c = (id: number, ip: string) => ({ env: { CLIENT_IP: ip }, req: {}, var: { user: { id }, hub: { limit: (k: string, max: number, _: number, n: number) => { const t = (used.get(k) || 0) + n; if (t > max) return false; used.set(k, t); return true; } } } }) as unknown as Ctx, stop = { code: 429 };
  for (let id = 1; id <= 10; id++) await quota(c(id, '203.0.113.1'), 2e8); await assert.rejects(quota(c(1, '203.0.113.2'), 1), stop); await assert.rejects(quota(c(11, '203.0.113.1'), 1), stop); await quota(c(11, '203.0.113.2'), 1);
});
test('source address, counting and the sign-in cookie', async () => {
  const ip = (v: string) => ipOf({ env: { CLIENT_IP: v }, req: {} } as unknown as AnyCtx); assert.equal(ip('203.0.113.7'), '203.0.113.7'); assert.equal(ip('::ffff:203.0.113.7'), '203.0.113.7'); assert.equal(ip('2001:db8:1:2:aaaa::1'), ip('2001:0DB8:1:2:bbbb:1:2:3')); assert.notEqual(ip('2001:db8:1:2::1'), ip('2001:db8:1:3::1')); assert.equal(ip('2001:db8::1'), '2001:db8:0:0'); assert.equal(ip(''), '');
  const b = makeBurst(); assert.deepEqual([1, 2, 3].map(() => b('a', 2, 50)), [true, true, false]); assert.ok(b('b', 2, 50)); await new Promise(r => setTimeout(r, 60)); assert.ok(b('a', 2, 50));
  // The official address uses a cookie starting with __Host-; people signed in under the old name are moved over without signing in again
  const s = new Hono<AppEnv>(); s.use(async (c, n) => { c.set('db', { run: async () => {} } as unknown as Db); await n(); }); s.get('/in', async c => { await startSession(c, 1); return c.text('x'); }); s.get('/me', c => { const v = readSid(c); if (v) renameSid(c, Date.now() + 1e6); return c.text(String(v)); }); s.get('/out', c => { clearSid(c); return c.text('x'); });
  const go = async (p: string, cookie = '', env: { PUBLIC_URL?: string } = { PUBLIC_URL: 'https://a.example' }): Promise<[string, string[]]> => { const r = await s.request('http://a.example' + p, { headers: { cookie } }, env); return [await r.text(), r.headers.getSetCookie()]; };
  const [, [c1]] = await go('/in'); assert.match(c1, /^__Host-sid=[\w-]{43}; Max-Age=7776000; Path=\/; HttpOnly; Secure; SameSite=Lax$/); assert.match((await go('/in', '', {}))[1][0], /^sid=[\w-]{43}; Max-Age=\d+; Path=\/; HttpOnly; SameSite=Lax$/);
  const [v, moved] = await go('/me', 'sid=old'); assert.equal(v, 'old'); assert.match(moved[0], /^__Host-sid=old;.*Secure/); assert.match(moved[1], /^sid=; Max-Age=0/); assert.deepEqual(await go('/me', '__Host-sid=new; sid=planted'), ['new', []]); assert.equal((await go('/out', '__Host-sid=a; sid=b'))[1].length, 2);
});
