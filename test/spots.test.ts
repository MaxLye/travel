// Places marked on the trip map, choosing maps, the Google key
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import WebSocket from 'ws';
import { MAPS, baseOf, isMap } from '../shared/maps.ts';
import { KINDS, MAX_SPOTS, pointOf } from '../shared/place.ts';
import { TABLES } from '../worker/backup.ts';
import { makeDb } from '../worker/util.ts';
import type { Activity, Member, Spot } from '../shared/types.ts';
import { start, type Res } from './backend.ts';

const kind = process.env.BACKEND || 'd1'; if (process.env.DB_CONFIG_SPOTS) process.env.DB_CONFIG = process.env.DB_CONFIG_SPOTS;
const back = await start(kind, kind === 'd1' ? 3977 : 3976), B = back.url, db = makeDb(back.db); test.after(() => back.stop());
class U {
  declare id: number; declare login: string; declare c?: string;
  async call(m: string, u: string, body?: object | null): Promise<Res> { const r = await fetch(B + '/api' + u, { method: m, headers: { cookie: this.c || '' }, body: body && JSON.stringify(body) }), sc = r.headers.get('set-cookie'); if (sc) this.c = sc.split(';')[0]; return { s: r.status, j: await r.json().catch(() => null) }; }
  async ok(...a: Parameters<U['call']>): Promise<any> { const r = await this.call(...a); assert.equal(r.s, 200, JSON.stringify([a.slice(0, 2), r])); return r.j; }
  async no(code: number, ...a: Parameters<U['call']>): Promise<any> { const r = await this.call(...a); assert.equal(r.s, code, JSON.stringify([a.slice(0, 2), r])); return r.j; }
}
const PW = 'tabi-kaki-1', mk = async (id: string) => { const login = 'sp' + id, u = new U(); u.login = login; await u.ok('POST', '/register', { login, name: 'Name-' + login, password: PW }); u.id = (await u.ok('GET', '/me')).user.id; return u; };
const team = async (o: U, list: U[]) => { const G = (await o.ok('POST', '/groups', { name: 'Hat Yai', base: 'MYR', rates: {}, end_date: '2026-12-31' })).id; await o.ok('POST', `/groups/${G}/invites`, {}); const t = (await o.ok('GET', `/groups/${G}/invites`))[0].link_token; for (const u of list) await u.ok('POST', '/join/' + t); return { G, g: `/groups/${G}`, t }; };
const HOTEL = { name: 'Hotel', kind: 'stay', note: 'Lobby on the second floor', lat: 7.0086171, lng: 100.4746999 }, see = async (u: U, g: string): Promise<Spot[]> => (await u.ok('GET', g)).group.spots, perm = (o: U, u: U, g: string, p: object) => o.ok('PUT', `${g}/members/${u.id}`, { can_expenses: false, can_members: false, ...p }), acts = async (u: U, g: string): Promise<Activity[]> => (await u.ok('GET', g + '/activity')).items.filter((a: Activity) => /spot|map/.test(a.action));

test('reads pasted positions, and the addresses that open are right', () => {
  const at = { lat: 7.0086, lng: 100.4747 };
  for (const s of ['7.0086, 100.4747', ' 7.0086 100.4747 ', '7.0086，100.4747', '(7.0086, 100.4747)', 'https://www.google.com/maps?q=7.0086,100.4747', 'https://www.google.com/maps/search/?api=1&query=7.0086%2C100.4747', 'https://www.google.com/maps/place/Hotel/@6.9,100.1,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d7.0086!4d100.4747!16s', 'https://www.google.com/maps/search/7.0086,+100.4747?entry=tts', 'https://www.openstreetmap.org/?mlat=7.0086&mlon=100.4747#map=17/7.1/100.5', 'https://www.openstreetmap.org/#map=17/7.0086/100.4747', 'https://www.google.com/maps/@7.0086,100.4747,15z']) assert.deepEqual(pointOf(s), at, s);
  assert.deepEqual(pointOf('-33.8568, 151.2153'), { lat: -33.8568, lng: 151.2153 }); for (const s of ['', 'Hotel', 'https://maps.app.goo.gl/AbC123', '100.4747, 7.0086', '99999, 1', '%E0%A4%A', '7.0086']) assert.equal(pointOf(s), null, s);
  const p = { ...at, name: 'Hotel & <b>#1' }; assert.deepEqual(Object.keys(MAPS), ['osm', 'google', 'amap', 'baidu']); for (const m of Object.values(MAPS)) { const u = new URL(m.open(p)); assert.equal(u.protocol, 'https:'); assert.ok(u.href.includes('7.0086') && u.href.includes('100.4747')); assert.doesNotMatch(u.href, /[<>]|& /); }
  const a = new URL(MAPS.amap.open(p)).searchParams, b = new URL(MAPS.baidu.open(p)).searchParams; assert.deepEqual([a.get('position'), a.get('coordinate'), a.get('name')], ['100.4747,7.0086', 'wgs84', p.name]); assert.deepEqual([b.get('location'), b.get('coord_type'), b.get('title')], ['7.0086,100.4747', 'wgs84', p.name]);
  assert.deepEqual((['google', 'amap', 'baidu', 'osm'] as const).map(m => [baseOf(m, 'k'), baseOf(m, null)]), [['google', 'osm'], ['osm', 'osm'], ['osm', 'osm'], ['osm', 'osm']]); assert.ok(!isMap('constructor') && !isMap(null));
  const h = fs.readFileSync('public/_headers', 'utf8'); for (const k of ['img-src', 'connect-src']) assert.ok(h.match(new RegExp(k + ' [^;]*'))![0].split(' ').includes('https://tile.googleapis.com')); assert.ok(TABLES.includes('spots'));
});

test('places: only people allowed to manage the plan and map can add, edit and delete, and the history records it', async () => {
  const [o, a, b, x] = await Promise.all(['o', 'a', 'b', 'x'].map(mk)), { G, g, t: t0 } = await team(o, [a, b]), other = await team(x, []), S = g + '/spots';
  const got: any[] = []; const w = new WebSocket(B.replace('http', 'ws') + '/api/ws', { headers: { cookie: b.c } }); await new Promise<void>((ok, no) => { w.on('open', ok); w.on('error', no); }); w.on('message', d => got.push(JSON.parse(String(d))));
  // Not allowed at first, not even for those who manage members; only the owner can give it
  const can = async (u: U) => { const d = await u.ok('GET', g); return [d.me.can_spots, !!d.members.find((m: Member) => m.id === u.id).can_spots]; }; assert.deepEqual([await can(o), await can(a)], [[true, false], [false, false]]); await a.no(403, 'POST', S, HOTEL); await perm(o, b, g, { can_members: true }); await b.no(403, 'POST', S, HOTEL); await b.no(403, 'PUT', `${g}/members/${a.id}`, { can_spots: true }); await a.no(403, 'PUT', `${g}/members/${a.id}`, { can_spots: true });
  await perm(o, a, g, { can_spots: true }); await perm(o, a, g, {}); assert.deepEqual(await can(a), [true, true]); /* old pages do not send it, and it is not taken away */ const [p] = (await o.ok('GET', g + '/activity')).items.filter((v: Activity) => v.action === 'member.permissions'); assert.deepEqual([p.entity_id, p.data], [a.id, { before: { can_expenses: false, can_members: false, can_spots: false }, after: { can_expenses: false, can_members: false, can_spots: true } }]);
  await b.no(403, 'DELETE', `${g}/members/${a.id}`); // Those who manage members cannot remove someone the owner gave permission to
  for (const v of [{ name: '' }, { name: 'x'.repeat(61) }, { kind: 'bomb' }, { kind: 'constructor' }, { kind: null }, { note: 'x'.repeat(301) }, { lat: 91 }, { lat: '7' }, { lng: null }]) await a.no(400, 'POST', S, { ...HOTEL, ...v });
  await x.no(404, 'POST', S, HOTEL); await new U().no(401, 'POST', S, HOTEL);
  const { id } = await a.ok('POST', S, HOTEL); assert.deepEqual(await see(b, g), [{ id, user_id: a.id, name: 'Hotel', kind: 'stay', note: 'Lobby on the second floor', lat: 7.00862, lng: 100.4747 }]); for (let i = 0; i < 40 && !got.length; i++) await new Promise(r => setTimeout(r, 50)); assert.ok(got.some(v => v.t === 'group' && v.id === G)); w.close();
  assert.deepEqual(await see(x, other.g), []);
  // Without the permission nobody can edit or delete, those who manage members included
  await b.no(403, 'PUT', `${S}/${id}`, HOTEL); await b.no(403, 'DELETE', `${S}/${id}`); await x.no(404, 'PUT', `${S}/${id}`, HOTEL); await x.no(404, 'PUT', `${other.g}/spots/${id}`, HOTEL); await x.no(404, 'DELETE', `${other.g}/spots/${id}`); await a.no(404, 'PUT', `${S}/99999`, HOTEL); await a.no(400, 'PUT', `${S}/${id}`, { ...HOTEL, name: ' ' });
  await a.ok('PUT', `${S}/${id}`, { ...HOTEL, note: 'Ground floor' }); await a.ok('PUT', `${S}/${id}`, { ...HOTEL, note: 'Ground floor' }); await o.ok('PUT', `${S}/${id}`, { ...HOTEL, note: 'Ground floor', lat: 7.01 }); assert.deepEqual((await see(a, g)).map(s => [s.user_id, s.note, s.lat]), [[a.id, 'Ground floor', 7.01]]);
  // After losing the permission not even my own can be changed; the next person in charge can delete what others added
  await perm(o, a, g, { can_spots: false }); for (const m of ['PUT', 'DELETE']) await a.no(403, m, `${S}/${id}`, HOTEL); await perm(o, b, g, { can_spots: true }); await b.ok('DELETE', `${S}/${id}`); assert.deepEqual(await see(a, g), []); await b.no(404, 'DELETE', `${S}/${id}`);
  // History: nothing for an edit without changes, and never the coordinates
  const l = await acts(o, g); assert.deepEqual(l.map(v => [v.action, v.actor_id, v.entity_id]), [['spot.delete', b.id, id], ['spot.update', o.id, id], ['spot.update', a.id, id], ['spot.create', a.id, id]]); assert.deepEqual(l.map(v => v.data.moved), [undefined, true, false, undefined]); assert.equal(l[2].data.before.note, 'Lobby on the second floor'); assert.ok(!/100\.47|7\.0/.test(JSON.stringify(l)));
  // The most there can be
  const t = Date.now(); for (let i = 0; i < MAX_SPOTS - 1; i += 50) await db.batch(Array.from({ length: Math.min(50, MAX_SPOTS - 1 - i) }, (_, k) => db.q('INSERT INTO spots(group_id,user_id,name,kind,lat,lng,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)', G, o.id, 's' + (i + k), 'other', 1, 1, t, t))); await b.ok('POST', S, HOTEL); await b.no(400, 'POST', S, HOTEL);
  // Leaving takes the permission away, and it has to be given again after joining again
  await b.ok('DELETE', `${g}/members/${b.id}`); await b.ok('POST', '/join/' + t0); assert.deepEqual(await can(b), [false, false]);
  assert.ok(Object.keys(KINDS).every(k => k.length <= 10));
});

test('choosing maps: the owner picks the default, everyone can change their own; deleting the account', async () => {
  const [o, a] = await Promise.all(['mo', 'ma'].map(mk)), { G, g } = await team(o, [a]), mine = async (u: U) => (await u.ok('GET', '/me')).user.map, set = async (u: U) => (await u.ok('GET', g)).group.map;
  assert.deepEqual([await set(a), await mine(a), (await a.ok('GET', '/me')).gmap], ['osm', null, 'test-key']); assert.ok(!JSON.stringify(await new U().no(401, 'GET', '/me')).includes('test-key'));
  await a.no(403, 'PUT', g + '/map', { map: 'google' }); for (const map of ['bing', null, 'constructor', 1]) await o.no(400, 'PUT', g + '/map', { map }); await o.ok('PUT', g + '/map', { map: 'google' }); await o.ok('PUT', g + '/map', { map: 'google' }); assert.equal(await set(a), 'google'); assert.deepEqual((await acts(a, g)).map(v => [v.action, v.data]), [['group.map', { before: 'osm', after: 'google' }]]);
  for (const map of ['bing', undefined, '', 'constructor']) await a.no(400, 'PUT', '/me/map', { map }); await a.ok('PUT', '/me/map', { map: 'amap' }); { const look = async (u: U) => (await u.ok('GET', '/me')).user.look; assert.equal(await look(a), null); for (const x of ['dim', undefined, '', 1]) await a.no(400, 'PUT', '/me/map-look', { look: x }); await a.ok('PUT', '/me/map-look', { look: 'dark' }); assert.deepEqual([await look(a), await look(o)], ['dark', null]); await a.ok('PUT', '/me/map-look', { look: null }); assert.equal(await look(a), null); } assert.deepEqual([await mine(a), await mine(o), await set(o)], ['amap', null, 'google']); await a.ok('PUT', '/me/map', { map: null }); assert.equal(await mine(a), null); await a.ok('PUT', '/me/map', { map: 'baidu' });
  // Changing other settings does not touch the maps; places stay after deleting an account while others are in the trip, and are cleared when the last one goes
  await o.ok('PUT', g, { name: 'Hat Yai 2', base: 'MYR', rates: {}, end_date: '2026-12-31' }); assert.equal(await set(a), 'google'); const bye = async (u: U, b = {}) => { const { step } = await u.ok('POST', '/me/delete/check', { password: PW, ...b }); await u.ok('POST', '/me/delete', { step, login: u.login, ...b }); };
  await perm(o, a, g, { can_spots: true }); await a.ok('POST', g + '/spots', HOTEL); await bye(a); assert.equal(Number((await db.get<{ can_spots: number }>('SELECT can_spots FROM members WHERE group_id=? AND user_id=?', G, a.id))!.can_spots), 0); assert.equal((await see(o, g)).length, 1); assert.equal((await db.get<{ map: string | null }>('SELECT map FROM users WHERE id=?', a.id))!.map, null); await bye(o); assert.equal(await db.get('SELECT 1 FROM spots WHERE group_id=?', G), null);
});
