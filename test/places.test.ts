// Live location: only visible in the same trip, gone after it expires, stops, signs out or leaves; only the last point is kept
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import WebSocket from 'ws';
import { LEASE, TILES, USING, metres } from '../shared/place.ts';
import { TABLES } from '../worker/backup.ts';
import { expire } from '../worker/expire.ts';
import type { HubApi } from '../worker/types.ts';
import { makeDb } from '../worker/util.ts';
import type { Place, Sharing } from '../shared/types.ts';
import { start, type Res } from './backend.ts';

const kind = process.env.BACKEND || 'd1'; if (process.env.DB_CONFIG_PLACES) process.env.DB_CONFIG = process.env.DB_CONFIG_PLACES;
const back = await start(kind, kind === 'd1' ? 3975 : 3974), B = back.url, db = makeDb(back.db); test.after(() => back.stop());
class U {
  declare id: number; declare login: string; declare c?: string; declare got: any[]; declare w: WebSocket;
  async call(m: string, u: string, body?: object | null): Promise<Res> { const r = await fetch(B + '/api' + u, { method: m, headers: { cookie: this.c || '' }, body: body && JSON.stringify(body) }), sc = r.headers.get('set-cookie'); if (sc) this.c = sc.split(';')[0]; return { s: r.status, j: await r.json().catch(() => null) }; }
  async ok(...a: Parameters<U['call']>): Promise<any> { const r = await this.call(...a); assert.equal(r.s, 200, JSON.stringify([a.slice(0, 2), r])); return r.j; }
  async no(code: number, ...a: Parameters<U['call']>): Promise<any> { const r = await this.call(...a); assert.equal(r.s, code, JSON.stringify([a.slice(0, 2), r])); return r.j; }
  listen() { this.got = []; return new Promise<void>((ok, no) => { const w = this.w = new WebSocket(B.replace('http', 'ws') + '/api/ws', { headers: { cookie: this.c } }); w.on('open', ok); w.on('error', no); w.on('message', d => { const v = JSON.parse(String(d)); if (v.t === 'place') this.got.push(v); }); }); }
  async heard(n: number) { for (let i = 0; i < 60 && this.got.length < n; i++) await new Promise(r => setTimeout(r, 50)); return this.got.splice(0); }
}
const PW = 'tabi-kaki-1', mk = async (id: string) => { const login = 'pl' + id, u = new U(); u.login = login; await u.ok('POST', '/register', { login, name: 'Name-' + login, password: PW }); u.id = (await u.ok('GET', '/me')).user.id; return u; };
const again = async (u: U) => { const v = new U(); v.id = u.id; await v.ok('POST', '/login', { login: u.login, password: PW }); return v; }; // Another device of the same person
const team = async (o: U, list: U[]) => { const G = (await o.ok('POST', '/groups', { name: 'Hat Yai', base: 'MYR', rates: {}, end_date: '2026-12-31' })).id; await o.ok('POST', `/groups/${G}/invites`, {}); const t = (await o.ok('GET', `/groups/${G}/invites`))[0].link_token; for (const u of list) await u.ok('POST', '/join/' + t); return { G, g: `/groups/${G}`, t }; };
const at = <T>(lat: T, lng: number, acc = 12.4) => ({ lat, lng, acc }), HY = at(7.0086171, 100.4746999), ids = async (u: U, g: string): Promise<number[]> => (await u.ok('GET', g + '/places')).list.map((p: Place) => p.id).sort((p: number, q: number) => p - q);

test('distances and settings', () => {
  assert.equal(metres(at(7, 100), at(7, 100)), 0); assert.ok(Math.abs(metres(at(0, 0), at(0, 1)) - 111195) < 5); assert.ok(Math.abs(metres(at(3.1390, 101.6869), at(1.3521, 103.8198)) - 309e3) < 3e3); assert.ok(metres(at(10, 179.999), at(10, -179.999)) < 300);
  // Locations are not in the daily backup; the browser lets our own site locate and allows the map sources
  assert.ok(!TABLES.includes('places')); assert.match(fs.readFileSync('server/backup.ts', 'utf8'), /--ignore-table=\$\{cfg\.database\}\.places/);
  const h = fs.readFileSync('public/_headers', 'utf8'); assert.match(h, /geolocation=\(self\)/); assert.ok(h.match(/img-src [^;]*/)![0].split(' ').includes(new URL(TILES.replace(/[{}]/g, '')).origin)); assert.doesNotMatch(h.match(/connect-src [^;]*/)![0], /openstreetmap/);
});

test('sharing: visible in the same trip, not to strangers, and only the last point is kept', async () => {
  const [o, a, b, x] = await Promise.all(['o', 'a', 'b', 'x'].map(mk)), { G, g } = await team(o, [a, b]), other = await team(x, []);
  await Promise.all([a, b, x].map(u => u.listen()));
  for (const minutes of [0, 14, 1e6, '60', null, undefined]) await o.no(400, 'PUT', g + '/place', { minutes, ...HY });
  for (const p of [{}, at('7', 100), at(91, 0), at(0, 181), at(0, 0, -1), at(null, 0), { lat: 1, lng: 2 }]) { await o.no(400, 'PUT', g + '/place', { minutes: 60, ...p }); await o.no(400, 'POST', '/places', p); }
  await x.no(404, 'PUT', g + '/place', { minutes: 60, ...HY }); await x.no(404, 'GET', g + '/places'); await new U().no(401, 'GET', g + '/places'); await new U().no(401, 'POST', '/places', HY);
  assert.deepEqual(await a.ok('GET', g + '/places'), { list: [], sharing: [] }); assert.equal((await a.ok('GET', g)).group.live_until, null);
  // Without pressing share, a position sent by a device is not kept
  assert.deepEqual((await o.ok('POST', '/places', HY)).sharing, []); assert.deepEqual(await ids(a, g), []);
  const r = await o.ok('PUT', g + '/place', { minutes: 60, ...HY }); assert.deepEqual([r.sharing.length, r.sharing[0].id, r.sharing[0].here], [1, G, true]); assert.ok(r.sharing[0].left > 3.5e6 && r.sharing[0].left <= 3.6e6);
  const [p] = (await a.ok('GET', g + '/places')).list; assert.deepEqual(Object.keys(p).sort(), ['acc', 'age', 'id', 'lat', 'left', 'lng']); assert.deepEqual([p.id, p.lat, p.lng, p.acc], [o.id, 7.00862, 100.4747, 12]); assert.ok(p.age >= 0 && p.age < 5000);
  assert.ok((await b.ok('GET', g)).group.live_until > Date.now()); assert.deepEqual((await a.ok('GET', '/me')).sharing, []); assert.equal((await o.ok('GET', '/me')).sharing[0].id, G);
  // Moving: people in the trip are told right away, and the old point is not kept
  const seen = (await a.heard(1))[0]; assert.deepEqual([seen.id, seen.uid, seen.place.lat], [G, o.id, 7.00862]); await b.heard(1);
  await o.ok('POST', '/places', at(7.01, 100.48)); assert.equal((await b.heard(1))[0].place.lat, 7.01); assert.deepEqual((await a.ok('GET', g + '/places')).list.map((q: Place) => [q.lat, q.lng]), [[7.01, 100.48]]);
  assert.equal(Number((await db.get<{ n: number }>('SELECT count(*) n FROM places WHERE user_id=?', o.id))!.n), 1); await o.ok('PUT', g + '/place', { minutes: 15, ...HY }); assert.ok((await o.ok('GET', '/me')).sharing[0].left <= 9e5); assert.equal(Number((await db.get<{ n: number }>('SELECT count(*) n FROM places WHERE user_id=?', o.id))!.n), 1);
  // Stopping: told right away, and positions sent later are not added back
  await a.heard(2); await a.ok('PUT', g + '/place', { minutes: 60, ...HY }); await a.heard(1); await o.ok('DELETE', g + '/place'); assert.deepEqual((await a.heard(1)).map(v => [v.uid, v.place]), [[o.id, null]]); await o.ok('POST', '/places', HY); assert.deepEqual(await ids(b, g), [a.id]);
  // Strangers received nothing, and the history has no trace
  assert.deepEqual(x.got, []); assert.deepEqual(await ids(x, other.g), []); assert.ok(!JSON.stringify(await o.ok('GET', g + '/activity')).includes('100.4')); for (const u of [a, b, x]) u.w.close();
});

test('expiring, signing out, changing device, changing password, leaving, deleting the account', async () => {
  const [o, a, b] = await Promise.all(['eo', 'ea', 'eb'].map(mk)), { G, g, t } = await team(o, [a, b]), two = await team(a, [o]), go = (u: U, m = 60, w = g) => u.ok('PUT', w + '/place', { minutes: m, ...HY });
  // Expired: invisible, and a new position does not bring it back; cleared by the daily check
  await go(a); await go(b); await db.run('UPDATE places SET ends_at=? WHERE user_id=?', Date.now() - 1, a.id); assert.deepEqual(await ids(o, g), [b.id]); assert.deepEqual((await a.ok('GET', '/me')).sharing, []); assert.deepEqual((await a.ok('POST', '/places', HY)).sharing, []); assert.deepEqual(await ids(o, g), [b.id]);
  await expire({ var: { db, hub: { emit() {} } as unknown as HubApi }, env: {}, executionCtx: { waitUntil() {} } }); assert.deepEqual((await db.all<{ user_id: number }>('SELECT user_id FROM places WHERE group_id=?', G)).map(r => r.user_id), [b.id]);
  // Sent to two trips at once; after sharing from another device, that one sends and the old one is ignored
  await go(a); await go(a, 480, two.g); const m = at(5.5, 100.5); assert.equal((await a.ok('POST', '/places', m)).sharing.length, 2); for (const w of [g, two.g]) assert.equal((await o.ok('GET', w + '/places')).list.find((p: Place) => p.id === a.id).lat, 5.5);
  const a2 = await again(a); assert.deepEqual((await a2.ok('GET', '/me')).sharing.map((s: Sharing) => s.here), [false, false]); await go(a2); assert.deepEqual((await a.ok('POST', '/places', at(1, 1))).sharing.map((s: Sharing) => s.here), [false, false]); assert.equal((await o.ok('GET', g + '/places')).list.find((p: Place) => p.id === a.id).lat, 7.00862); await a2.ok('POST', '/places', m); assert.equal((await o.ok('GET', two.g + '/places')).list[0].lat, 5.5);
  assert.ok(!JSON.stringify([await o.ok('GET', g + '/places'), await a2.ok('GET', '/me')]).includes('sid'));
  // Signing out that device stops it; so does a password change elsewhere that signs it out
  await a2.ok('POST', '/logout', {}); assert.deepEqual(await ids(o, g), [b.id]); assert.deepEqual((await a.ok('GET', '/me')).sharing, []); const a3 = await again(a); await go(a3); assert.deepEqual(await ids(o, g), [a.id, b.id].sort((p, q) => p - q)); await a.ok('PUT', '/me/password', { old: PW, password: 'tabi-kaki-22' }); assert.deepEqual(await ids(o, g), [b.id]); assert.equal((await b.ok('GET', two.g + '/places').catch(() => 'no')), 'no');
  // Leaving or being removed deletes it, and joining again does not bring it back
  await go(b); await o.ok('DELETE', `${g}/members/${b.id}`); assert.deepEqual(await ids(o, g), []); await b.no(404, 'GET', g + '/places'); assert.equal(await db.get('SELECT 1 FROM places WHERE user_id=?', b.id), null); assert.deepEqual((await b.ok('POST', '/places', HY)).sharing, []);
  await go(a); await a.ok('DELETE', `${g}/members/${a.id}`); assert.deepEqual(await ids(o, g), []); await o.ok('POST', `/groups/${G}/invites`, {}); await a.ok('POST', '/join/' + (await o.ok('GET', `/groups/${G}/invites`))[0].link_token); assert.deepEqual(await ids(o, g), []); assert.ok(t);
  // Stop all at once; delete the account
  await go(o); await go(o, 60, two.g); await o.ok('DELETE', '/places'); assert.deepEqual([await ids(o, g), await ids(a, two.g)], [[], []]);
  const c = await mk('ec'); await c.ok('POST', '/join/' + (await o.ok('GET', `/groups/${G}/invites`))[0].link_token); await go(c); const { step } = await c.ok('POST', '/me/delete/check', { password: PW }); await c.ok('POST', '/me/delete', { step, login: c.login }); assert.deepEqual(await ids(o, g), []); assert.equal(await db.get('SELECT 1 FROM places WHERE user_id=?', c.id), null);
});

test('while using the app: visible only when open, stops when switched away, continues on return, ends only when stopped', async () => {
  const [o, a] = await Promise.all(['uo', 'ua'].map(mk)), { G, g } = await team(o, [a]), two = await team(o, [a]), row = (u: U) => db.get<{ lat: number; lng: number; at: number; mode: number }>('SELECT * FROM places WHERE user_id=? AND group_id=?', u.id, G), mine = async (u: U): Promise<Sharing[]> => (await u.ok('GET', '/me')).sharing; await a.listen();
  const r = await o.ok('PUT', g + '/place', { minutes: USING, ...HY }); assert.deepEqual([r.sharing[0].using, r.sharing[0].here, r.sharing[0].left > LEASE - 5000 && r.sharing[0].left <= LEASE], [true, true, true]);
  const [p] = (await a.ok('GET', g + '/places')).list; assert.deepEqual([p.id, p.using, p.lat], [o.id, true, 7.00862]); assert.equal((await a.heard(1))[0].place.using, true); assert.ok((await a.ok('GET', g)).group.live_until > Date.now());
  // Without moving it extends the lease and others are told; the position and its time stay the same
  await db.run('UPDATE places SET ends_at=?,at=? WHERE user_id=?', Date.now() + 5000, 111, o.id); assert.ok((await o.ok('POST', '/places/alive')).sharing[0].left > LEASE - 5000); const v = (await a.heard(1))[0]; assert.ok(v.place.left > LEASE - 5000 && v.place.lat === 7.00862); assert.equal(Number((await row(o))!.at), 111);
  // Switched away: hidden right away and the position cleared, but the setting stays; neither extending the lease nor a position from the background brings it back
  assert.deepEqual((await o.ok('POST', '/places/pause')).sharing, [{ id: G, left: 0, here: true, using: true }]); const [q] = await a.heard(1); assert.deepEqual([q.uid, q.place, q.paused], [o.id, null, true]); assert.deepEqual(await ids(a, g), []); assert.deepEqual([(await row(o))!.lat, (await row(o))!.lng], [0, 0]); assert.ok(!((await a.ok('GET', g)).group.live_until > Date.now()));
  await o.ok('POST', '/places/pause'); await o.ok('POST', '/places/alive'); for (const b of [HY, { ...HY, using: false }, { ...HY, using: 'true' }]) await o.ok('POST', '/places', b); assert.deepEqual([await ids(a, g), a.got.length], [[], 0]);
  // The daily check does not clear the setting; a position on return continues sharing
  const daily = () => expire({ var: { db, hub: { emit() {} } as unknown as HubApi }, env: {}, executionCtx: { waitUntil() {} } }); await daily(); assert.equal((await mine(o))[0].using, true); await o.ok('POST', '/places', { ...at(7.01, 100.48), using: true }); assert.deepEqual((await a.ok('GET', g + '/places')).list.map((x: Place) => x.lat), [7.01]); assert.equal((await a.heard(1))[0].place.lat, 7.01);
  // No chance to say so (battery, no network): hidden once the lease ends, and the daily check clears the position
  await db.run('UPDATE places SET ends_at=? WHERE user_id=?', Date.now() - 1, o.id); assert.deepEqual(await ids(a, g), []); await daily(); assert.deepEqual([(await row(o))!.lat, Number((await row(o))!.mode)], [0, 1]);
  // Another trip shared for a fixed time is not affected by switching away; someone else sharing does not delete the paused one
  await o.ok('PUT', two.g + '/place', { minutes: 60, ...HY }); await o.ok('POST', '/places', { ...HY, using: true }); assert.deepEqual([await ids(a, g), await ids(a, two.g)], [[o.id], [o.id]]); await o.ok('POST', '/places/pause'); await o.ok('POST', '/places', at(7.02, 100.4)); assert.deepEqual([await ids(a, g), (await a.ok('GET', two.g + '/places')).list[0].lat], [[], 7.02]); await a.ok('PUT', two.g + '/place', { minutes: 15, ...HY }); assert.ok(await row(o));
  // Another device sees this setting and can stop it; afterwards a position from the first device does not bring it back. Others are not affected
  const o2 = await again(o); assert.deepEqual((await mine(o2)).map(s => [s.id, s.here, !!s.using]), [[G, false, true], [two.G, false, false]].sort((x, y) => x[0] - y[0])); await o2.ok('POST', '/places/alive'); await o2.ok('POST', '/places', { ...HY, using: true }); assert.deepEqual(await ids(a, g), []); await o2.ok('DELETE', g + '/place'); await o.ok('POST', '/places', { ...HY, using: true }); assert.deepEqual([await ids(a, g), await row(o)], [[], null]);
  // Signing out the device removes the setting; it does not work signed out
  await o.ok('PUT', g + '/place', { minutes: USING, ...HY }); await o.ok('POST', '/places/pause'); await o.ok('POST', '/logout', {}); assert.equal(await row(o), null); await o2.ok('PUT', g + '/place', { minutes: USING, ...HY }); await db.run('DELETE FROM sessions WHERE user_id=?', o.id); await daily(); assert.equal(await row(o), null); for (const u of ['/places/alive', '/places/pause']) await new U().no(401, 'POST', u); a.w.close();
});
