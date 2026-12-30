// 把每一条路由都用没登录、外人、已离团、别团团主的身份打一遍。路由清单直接从程式取得，以后新增的也会被测到
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Hono } from 'hono';
import { app } from '../worker/app.ts';
import { clearSid, readSid, renameSid, startSession } from '../worker/session.ts';
import type { AnyCtx, AppEnv, Db } from '../worker/types.ts';
import { ipOf, makeBurst } from '../worker/util.ts';
import { start, type Call, type Res, ZH } from './backend.ts';

const kind = process.env.BACKEND || 'd1'; if (process.env.DB_CONFIG_ACCESS) process.env.DB_CONFIG = process.env.DB_CONFIG_ACCESS;
const back = await start(kind, kind === 'd1' ? 3955 : 3954), B = back.url; test.after(() => back.stop());
const WEBP = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64'), JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200)]), OGG = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(300)]);
class U {
  declare id: number; declare c?: string;
  async call(m: string, u: string, body?: object | null, h: Record<string, string> = {}): Promise<Res> { const r = await fetch(B + '/api' + u, { method: m, headers: { cookie: this.c || '', ...(!this.c && ZH), ...h }, body: m === 'GET' ? undefined : Buffer.isBuffer(body) ? body as Buffer : JSON.stringify(body || {}) }), sc = r.headers.get('set-cookie'); if (sc) this.c = sc.split(';')[0]; return { s: r.status, j: await r.json().catch(() => null) }; }
  async ok(...a: Call): Promise<any> { const r = await this.call(...a); assert.equal(r.s, 200, JSON.stringify([a.slice(0, 2), r])); return r.j; }
}
const mk = async (n: string) => { const u = new U(); await u.ok('POST', '/register', { login: 'acc-' + n, name: n, password: 'tabi-kaki-1' }); u.id = (await u.ok('GET', '/me')).user.id; return u; };
// 不用登录就能用的只有这些；新增时要想清楚再加进来
const OPEN = ['POST /register', 'POST /login', 'POST /login/2fa', 'POST /login/renew', 'POST /login/passkey', 'POST /login/passkey/options', 'POST /logout', 'GET /join/:token', 'GET /site', 'POST /pay/stripe'];
const ROUTES = [...new Set(app.routes.filter(r => r.method !== 'ALL').map(r => `${r.method} ${r.path.replace(/^\/api/, '')}`))];

test('每一条路由都挡得住没有权限的人', async () => {
  const [o, m, x, s] = await Promise.all(['owner', 'member', 'left', 'outsider'].map(mk)), G = (await o.ok('POST', '/groups', { name: 'G', base: 'MYR', end_date: '2026-12-31', rates: {} })).id, H = (await s.ok('POST', '/groups', { name: 'H', base: 'MYR', end_date: '2026-12-31', rates: {} })).id;
  await o.ok('POST', `/groups/${G}/invites`, {}); const inv = (await o.ok('GET', `/groups/${G}/invites`))[0]; for (const u of [m, x]) await u.ok('POST', '/join/' + inv.link_token);
  const exp = { title: '晚餐', amount: '30', currency: 'MYR', date: '2026-12-24', payer_id: o.id, users: [o.id, m.id, x.id], client_key: 'a1' }, eid = (await o.ok('POST', `/groups/${G}/expenses`, exp)).id, pid = (await o.ok('POST', `/groups/${G}/expenses/${eid}/photos`, JPG, { 'content-type': 'image/jpeg' })).photos[0], wid = (await o.ok('POST', `/groups/${G}/wards`, { name: '宝宝', guardian_id: o.id })).id, sid = (await o.ok('POST', `/groups/${G}/spots`, { name: '酒店', kind: 'stay', lat: 7, lng: 100 })).id, plan = (await o.ok('POST', `/groups/${G}/plans`, { title: '去看大象' })).id;
  const room = encodeURIComponent('g:' + G), dm = encodeURIComponent('d:' + [o.id, m.id].sort((a, b) => a - b).join(':')), W = { 'content-type': 'image/webp' };
  const img = (await o.ok('POST', `/rooms/${room}/image`, WEBP, W)).id, secret = (await o.ok('POST', `/rooms/${dm}/image`, WEBP, W)).id, voice = (await o.ok('POST', `/rooms/${dm}/voice?sec=1`, OGG, { 'content-type': 'audio/ogg' })).id; await o.ok('POST', `/rooms/${dm}/messages`, { body: '悄悄话' });
  const cid = (await o.ok('POST', '/circles', { users: [m.id, x.id], name: '小群' })).id, small = encodeURIComponent('s:' + cid); await o.ok('POST', `/rooms/${small}/messages`, { body: '小群的话' });
  await x.ok('DELETE', `/groups/${G}/members/${x.id}`); await x.ok('DELETE', `/circles/${cid}/members/${x.id}`); // 离开团不会自动离开小群，两个都要离开
  const all = async () => { const g = await o.ok('GET', `/groups/${G}`), a = await o.ok('GET', `/groups/${G}/activity?`), r = await o.ok('GET', `/rooms/${room}/messages`), d = await o.ok('GET', `/rooms/${dm}/messages`), q = await o.ok('GET', `/rooms/${small}/messages`), i = await o.ok('GET', `/groups/${G}/invites`); return JSON.stringify([g, a, r.items, d.items, q.items, i]); }, before = await all();
  // 内容看起来都合理，确保是被权限挡下，不是因为格式不对
  const body = { ...exp, client_key: 'zz', version: 1, name: 'x', guardian_id: s.id, to: s.id, can_expenses: true, can_members: true, can_spots: true, body: 'hi', id: 1, label: '', base: 'MYR', rates: {}, notify_chat: false, notify_expense: false, kind: 'stay', lat: 1, lng: 1, map: 'google', on: true, about: 'x', ask: 'x', options: ['a', 'b'], ends_at: Date.now() + 36e5, picks: [0] };
  const fire = (u: U, r: string, v: Record<string, string | number>) => { const [meth, p] = r.split(' '), url = p.replace(/:(\w+)/g, (_, k) => (v[k] as string) ?? '1'); return p.endsWith('/photos') ? u.call(meth, url, JPG, { 'content-type': 'image/jpeg' }) : p.endsWith('/image') ? u.call(meth, url, WEBP, W) : p.endsWith('/voice') ? u.call(meth, url + '?sec=1', OGG, { 'content-type': 'audio/ogg' }) : u.call(meth, url, body); };
  const V = (r: string) => ({ gid: G, eid, mid: r.includes('/photos/') ? pid : r.includes('/image/') ? img : voice, uid: r.includes('/wards/') ? wid : m.id, iid: inv.id, sid, cid, pid: plan, room, token: inv.link_token, base: 'MYR' });
  const denied = (r: string, who: string, x: Res, codes = [403, 404]) => assert.ok(codes.includes(x.s), `${who} ${r} → ${x.s} ${JSON.stringify(x.j).slice(0, 200)}`);
  assert.ok(ROUTES.length > 40, '路由清单不对'); let n = 0;
  for (const r of ROUTES) if (!OPEN.includes(r)) { denied(r, '没登录', await fire(new U(), r, V(r)), [401]); n++; }
  const scoped = ROUTES.filter(r => /:(gid|room|mid|uid|sid|cid)/.test(r));
  for (const r of scoped) for (const [who, u] of [['外人', s], ['已离团', x]] as const) { denied(r, who, await fire(u, r, V(r))); n++; if (r.includes(':room')) { for (const [w, v] of [['私讯', dm], ['小群', small]]) { denied(r, who + w, await fire(u, r, { ...V(r), room: v })); n++; } } }
  for (const [u, id] of [[s, secret], [x, secret]]) denied('私讯图片', '外人', await u.call('GET', `/image/${id}`)); // 私讯里的图片，知道编号也看不到
  // 自己是另一团的团主，拿别团的编号来套
  for (const r of scoped.filter(r => r.includes(':gid') && /:(eid|uid|iid|sid|pid)/.test(r))) { denied(r, '别团团主', await fire(s, r, { ...V(r), gid: H }), [400, 403, 404]); n++; }
  // 备注名只有自己看得到，团主也看不到
  await m.ok('PUT', `/me/aliases/${o.id}`, { name: '秘密外号' }); assert.equal((await m.ok('GET', '/me')).aliases[o.id], '秘密外号'); for (const u of [o, s, x]) assert.doesNotMatch(JSON.stringify(await u.ok('GET', '/me')), /秘密外号/);
  // 普通团员做不到的事
  for (const [meth, url, b] of [['PUT', `/groups/${G}`, body], ['PUT', `/groups/${G}/members/${m.id}`, body], ['PUT', `/groups/${G}/expenses/${eid}`, body], ['DELETE', `/groups/${G}/expenses/${eid}`], ['DELETE', `/groups/${G}/expenses/${eid}/photos/${pid}`], ['POST', `/groups/${G}/spots`, body], ['PUT', `/groups/${G}/spots/${sid}`, body], ['DELETE', `/groups/${G}/spots/${sid}`], ['PUT', `/groups/${G}/map`, body], ['PUT', `/groups/${G}/lock`, body], ['PUT', `/groups/${G}/about`, body], ['POST', `/groups/${G}/plans`, body], ['PUT', `/groups/${G}/plans/${plan}`, body], ['DELETE', `/groups/${G}/plans/${plan}`], ['GET', `/groups/${G}/invites`], ['POST', `/groups/${G}/invites`], ['DELETE', `/groups/${G}/invites/${inv.id}`], ['POST', `/groups/${G}/wards`, { ...body, guardian_id: m.id }], ['PUT', `/groups/${G}/wards/${wid}`, { ...body, guardian_id: m.id }], ['POST', `/groups/${G}/wards/${wid}/convert`, { to: m.id }], ['DELETE', `/groups/${G}/members/${wid}`], ['DELETE', `/groups/${G}/members/${o.id}`], ['POST', `/groups/${G}/expenses`, body]] as Call[]) { denied(`${meth} ${url}`, '普通团员', await m.call(meth, url, b), [400, 403]); n++; }
  assert.equal(await all(), before, '资料被动到了'); console.log(`共 ${n} 次，全部挡下`);
  // 别的网站送来的请求一律不收，包括即时连线
  for (const origin of ['https://evil.example', 'null', B.replace('http', 'https') + '.evil.example']) { assert.equal((await o.call('POST', '/groups', { name: 'x', base: 'MYR', end_date: '2026-12-31', rates: {} }, { origin })).s, 403); assert.equal((await o.call('GET', '/ws', null, { origin })).s, 403); }
  assert.equal((await o.call('GET', '/me', null, { 'x-user': String(m.id) })).s, 412); assert.equal((await o.call('GET', '/me', null, { 'x-user': String(o.id) })).s, 200);
});

const until = async (q: string, want: number) => { for (let i = 0; ; i++) { const { n } = (await back.rows<{ n: number }>(q))[0]; if (n === want || i > 20) return n; await new Promise(r => setTimeout(r, 100)); } }; // 测试是从旁边读资料库档，偶尔会慢半拍
const IP = (ip: string) => ({ 'x-real-ip': ip, 'cf-connecting-ip': ip }), login = (l: string, p: string, ip: string) => new U().call('POST', '/login', { login: l, password: p }, IP(ip)).then(r => r.s);

test('假冒别人的即时连线', async () => {
  const u = await mk('ws1');
  for (const method of ['POST', 'PUT', 'GET']) for (const p of ['/api/ws', '/api/%77s', '/api/ws?x=1']) {
    const r = await new Promise<number | string | undefined>((ok, no) => { const q = http.request(B + p, { method, headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', 'x-uid': String(u.id), 'x-sid': 'x', 'x-exp': '9999999999999' } }); q.on('response', x => { x.resume(); ok(x.statusCode); }); q.on('upgrade', (x, s) => { s.destroy(); ok(101); }); q.on('error', no); q.setTimeout(4000, () => { q.destroy(); ok('没有回应'); }); q.end(); });
    assert.ok([401, 404, 405].includes(r as number), `${method} ${p} → ${r}`);
  }
});
test('狂试密码：挡得住，也锁不了别人', async () => {
  await mk('victim'); const bad = await Promise.all(Array.from({ length: 11 }, () => login('acc-victim', 'wrong-pass', '203.0.113.7')));
  assert.deepEqual([bad.filter(s => s === 401).length, bad.filter(s => s === 429).length], [10, 1]);
  assert.equal(await login('acc-victim', 'tabi-kaki-1', '203.0.113.7'), 429); assert.equal(await login('acc-victim', 'tabi-kaki-1', '203.0.113.8'), 200); // 本人在别的地方照样登录
  const spray = await Promise.all(Array.from({ length: 65 }, (_, i) => login('nobody' + i, 'some-pass', '203.0.113.9'))); assert.equal(spray.filter(s => s === 429).length, 5); // 轮流试很多账号
  assert.equal(await login('acc-victim', 'tabi-kaki-1', '203.0.113.10'), 200);
  if (kind === 'mysql') { const r = await new U().call('POST', '/login', { login: 'acc-victim', password: 'tabi-kaki-1' }, { 'x-real-ip': '203.0.113.9', 'cf-connecting-ip': '1.2.3.4', 'x-forwarded-for': '1.2.3.4' }); assert.equal(r.s, 429); } // 自己写的来源位址不算
  const reg = (l: string, p: string) => new U().call('POST', '/register', { login: l, name: 'x', password: p }).then(r => r.s);
  for (const p of ['password1', 'PassWord123', '12345678', '11111111', 'abcdefgh', 'weakuser1', 'woaini1314']) assert.equal(await reg('weakuser', p), 400, p);
  for (const [l, p] of [['weakuser', 'correct-horse'], ['weakuser2', '我们去清迈玩吧']]) assert.equal(await reg(l, p), p.length < 8 ? 400 : 200);
});
test('改密码后，被登出的装置收不到推播', async () => {
  const u = await mk('push'), sub = (i: number) => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/' + i, keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) } }), n = `SELECT count(*) n FROM push_subs WHERE user_id=${u.id}`;
  for (let i = 0; i < 13; i++) await u.ok('POST', '/push', sub(i)); assert.equal(await until(n, 10), 10); // 每人最多 10 台
  for (const bad of ['https://evil.example/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com:8443/x', 'https://x@evil.example/fcm.googleapis.com']) assert.equal((await u.call('POST', '/push', { ...sub(1), endpoint: bad })).s, 400, bad);
  const { endpoint, keys } = sub(1); for (const odd of [{}, { endpoint }, { keys }, { endpoint: [endpoint], keys }, { endpoint, keys: 'x' }, { endpoint, keys: { ...keys, p256dh: [keys.p256dh] } }, { endpoint, keys: { ...keys, auth: [keys.auth] } }]) assert.equal((await u.call('POST', '/push', odd)).s, 400, JSON.stringify(odd)); // 格式不对要好好拒绝，不是系统出错
  const other = new U(); await other.ok('POST', '/login', { login: 'acc-push', password: 'tabi-kaki-1' }); await u.ok('PUT', '/me/password', { old: 'tabi-kaki-1', password: 'tabi-kaki-2', endpoint: sub(12).endpoint });
  assert.equal((await other.call('GET', '/me')).s, 401); assert.equal(await until(n, 1), 1); assert.equal((await back.rows<{ e: string }>(`SELECT endpoint e FROM push_subs WHERE user_id=${u.id}`))[0].e, sub(12).endpoint);
});
test('移出团员、奇怪的房号、汇率与档案', async () => {
  const [o, m, x] = await Promise.all(['o2', 'm2', 'x2'].map(mk)), G = (await o.ok('POST', '/groups', { name: 'G', base: 'MYR', end_date: '2026-12-31', rates: { THB: 8 } })).id, g = `/groups/${G}`; await o.ok('POST', g + '/invites', {}); const t = (await o.ok('GET', g + '/invites'))[0].link_token; await m.ok('POST', '/join/' + t); await x.ok('POST', '/join/' + t);
  await x.ok('DELETE', `${g}/members/${x.id}`); assert.equal((await x.call('POST', '/join/' + t)).s, 200); // 自己离开的，还可以用旧链接回来
  await o.ok('DELETE', `${g}/members/${x.id}`); for (const u of [x, await mk('x2b')]) assert.equal((await u.call('POST', '/join/' + t)).s, 404); // 被移出的，换个账号也回不来
  const [lo, hi] = [o.id, m.id].sort((a, b) => a - b); for (const r of [`g:0${G}`, `g:${G} `, `G:${G}`, `g:${G}:1`, `d:0${lo}:${hi}`, `d:${hi}:${lo}`, `d:${o.id}:${o.id}`]) assert.equal((await o.call('POST', `/rooms/${encodeURIComponent(r)}/messages`, { body: 'x' })).s, 404, r);
  for (const r of [1e-320, 1e-9, 0, -1, 1e300, 'x', null]) assert.equal((await o.call('PUT', g, { name: 'G', end_date: '2026-12-31', rates: { THB: r } })).s, 400, String(r));
  const e = { title: 't', amount: '9999999999', currency: 'THB', date: '2026-12-24', payer_id: o.id, users: [o.id, m.id], client_key: 'big' }; await o.ok('POST', g + '/expenses', e); assert.equal((await o.call('PUT', g, { name: 'G', end_date: '2026-12-31', rates: { THB: 1e-7 } })).s, 400); assert.equal((await o.ok('GET', g)).expenses.length, 1);
  const room = `/rooms/${encodeURIComponent('g:' + G)}`; for (const ct of ['constructor', 'text/html', 'image/svg+xml', '__proto__']) assert.equal((await o.call('POST', room + '/voice?sec=1', OGG, { 'content-type': ct })).s, 400, ct);
  for (const f of ['<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>', '<html><script>alert(1)</script>'.repeat(9)]) for (const p of [room + '/image', `${g}/expenses/1/photos`]) assert.ok([400, 404].includes((await o.call('POST', p, Buffer.from(f), { 'content-type': 'image/webp' })).s));
  await o.ok('PUT', '/me', { name: 'A\u202eB\rBEGIN:VCARD\u0000\u001b[31m', contacts: [] }); assert.equal((await o.ok('GET', '/me')).user.name, 'AB\nBEGIN:VCARD[31m');
  const img = (await o.ok('POST', room + '/image', WEBP, { 'content-type': 'image/webp' })).id, h = (await fetch(`${B}/api/image/${img}`, { headers: { cookie: o.c! } })).headers; assert.deepEqual(['content-type', 'cache-control', 'x-content-type-options', 'cross-origin-resource-policy'].map(k => h.get(k)), ['image/webp', 'no-store', 'nosniff', 'same-origin']); assert.match(h.get('content-security-policy')!, /default-src 'none'/);
  for (const [u, s] of [['/api/me', 401], ['/api/none', 401], ['/api/login', 404]]) { const r = await fetch(B + u); assert.equal(r.status, s); assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); }
});
test('来源位址、计次与登录 cookie', async () => {
  const ip = (v: string) => ipOf({ env: { CLIENT_IP: v }, req: {} } as unknown as AnyCtx); assert.equal(ip('203.0.113.7'), '203.0.113.7'); assert.equal(ip('::ffff:203.0.113.7'), '203.0.113.7'); assert.equal(ip('2001:db8:1:2:aaaa::1'), ip('2001:0DB8:1:2:bbbb:1:2:3')); assert.notEqual(ip('2001:db8:1:2::1'), ip('2001:db8:1:3::1')); assert.equal(ip('2001:db8::1'), '2001:db8:0:0'); assert.equal(ip(''), '');
  const b = makeBurst(); assert.deepEqual([1, 2, 3].map(() => b('a', 2, 50)), [true, true, false]); assert.ok(b('b', 2, 50)); await new Promise(r => setTimeout(r, 60)); assert.ok(b('a', 2, 50));
  // 正式网址用 __Host- 开头的 cookie；旧名字登录的人自动换过去，不用重新登录
  const s = new Hono<AppEnv>(); s.use(async (c, n) => { c.set('db', { run: async () => {} } as unknown as Db); await n(); }); s.get('/in', async c => { await startSession(c, 1); return c.text('x'); }); s.get('/me', c => { const v = readSid(c); if (v) renameSid(c, Date.now() + 1e6); return c.text(String(v)); }); s.get('/out', c => { clearSid(c); return c.text('x'); });
  const go = async (p: string, cookie = '', env: { PUBLIC_URL?: string } = { PUBLIC_URL: 'https://a.example' }): Promise<[string, string[]]> => { const r = await s.request('http://a.example' + p, { headers: { cookie } }, env); return [await r.text(), r.headers.getSetCookie()]; };
  const [, [c1]] = await go('/in'); assert.match(c1, /^__Host-sid=[\w-]{43}; Max-Age=7776000; Path=\/; HttpOnly; Secure; SameSite=Lax$/); assert.match((await go('/in', '', {}))[1][0], /^sid=[\w-]{43}; Max-Age=\d+; Path=\/; HttpOnly; SameSite=Lax$/);
  const [v, moved] = await go('/me', 'sid=old'); assert.equal(v, 'old'); assert.match(moved[0], /^__Host-sid=old;.*Secure/); assert.match(moved[1], /^sid=; Max-Age=0/); assert.deepEqual(await go('/me', '__Host-sid=new; sid=planted'), ['new', []]); assert.equal((await go('/out', '__Host-sid=a; sid=b'))[1].length, 2);
});
