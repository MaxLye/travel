// Reports and mutes, anonymous reviews: the threshold is right, no response shows who did it, and the database knows
import test from 'node:test';
import assert from 'node:assert/strict';
import { needed } from '../shared/report.ts';
import { makeDb } from '../worker/util.ts';
import type { Activity, Member, RoomData } from '../shared/types.ts';
import { start, type Call, type Res } from './backend.ts';

const kind = process.env.BACKEND || 'd1'; if (process.env.DB_CONFIG_PEOPLE) process.env.DB_CONFIG = process.env.DB_CONFIG_PEOPLE;
const back = await start(kind, kind === 'd1' ? 3935 : 3934), B = back.url, db = makeDb(back.db); test.after(() => back.stop());
const WEBP = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64'), W = { 'content-type': 'image/webp' };
class U {
  declare id: number; declare c?: string;
  async call(m: string, u: string, body?: object | null, h: Record<string, string> = {}): Promise<Res> { const r = await fetch(B + '/api' + u, { method: m, headers: { cookie: this.c || '', ...h }, body: Buffer.isBuffer(body) ? body as Buffer : body && JSON.stringify(body) }), sc = r.headers.get('set-cookie'); if (sc) this.c = sc.split(';')[0]; return { s: r.status, j: await r.json().catch(() => null) }; }
  async ok(...a: Call): Promise<any> { const r = await this.call(...a); assert.equal(r.s, 200, JSON.stringify([a.slice(0, 2), r])); return r.j; }
  async no(code: number, ...a: Call): Promise<any> { const r = await this.call(...a); assert.equal(r.s, code, JSON.stringify([a.slice(0, 2), r])); return r.j; }
}
const mk = async (id: string) => { const login = 'pp' + id, u = new U(); await u.ok('POST', '/register', { login, name: 'Name-' + login, password: 'tabi-kaki-1' }); u.id = (await u.ok('GET', '/me')).user.id; return u; };
const team = async (o: U, list: U[]) => { const G = (await o.ok('POST', '/groups', { name: 'Hat Yai', base: 'MYR', rates: {}, end_date: '2026-12-31' })).id; await o.ok('POST', `/groups/${G}/invites`, {}); const t = (await o.ok('GET', `/groups/${G}/invites`))[0].link_token; for (const u of list) await u.ok('POST', '/join/' + t); return { G, g: `/groups/${G}`, t, R: `/rooms/${encodeURIComponent('g:' + G)}` }; };
interface Report { reporter_id: number; message_id: number | null; reason: string; outcome: string }
interface Why { message_id: number | null; reason: string }
interface Review { stars: number; body: string; mine: boolean; day: string }

test('threshold: rounded up from the ratio, at least two people', () => {
  for (const [r, v, n] of [[50, 13, 7], [50, 14, 7], [100, 13, 13], [10, 13, 2], [10, 1, 2], [70, 10, 7], [30, 10, 3], [1, 100, 2], [51, 100, 51], [33, 3, 2]]) assert.equal(needed(r, v), n, `${r}% ${v}`);
});

test('reports: muted once the ratio is reached, and can be reported again after it is lifted', async () => {
  const [o, bad, a, b, c, x] = await Promise.all(['ro', 'rbad', 'ra', 'rb', 'rc', 'rx'].map(mk)), { G, g, R, t } = await team(o, [bad, a, b, c]), P = `${g}/members/${bad.id}`, me = async (u: U) => (await u.ok('GET', g)).me, say = (u: U, body = 'words') => u.call('POST', R + '/messages', { body });
  const w = (await o.ok('POST', g + '/wards', { name: 'Baby', guardian_id: o.id })).id; await o.ok('PUT', `${g}/members/${a.id}`, { can_members: true });
  // Ratio: 50% at first, visible to everyone, only the owner can change it
  assert.equal((await b.ok('GET', g)).group.report_ratio, 50); for (const u of [a, b]) await u.no(403, 'PUT', g + '/report-ratio', { ratio: 10 }); await x.no(404, 'PUT', g + '/report-ratio', { ratio: 10 }); for (const ratio of [0, 101, 1.5, '50', null, undefined]) await o.no(400, 'PUT', g + '/report-ratio', { ratio });
  await o.ok('PUT', g + '/report-ratio', { ratio: 70 }); assert.equal((await bad.ok('GET', g)).group.report_ratio, 70);
  const m = (await say(bad, 'Something rude')).j, other = (await say(a)).j; let s = await a.ok('GET', P + '/report'); assert.deepEqual([s.ratio, s.voters, s.need, s.count, s.mine, s.muted], [70, 4, 3, 0, false, false]); // Managed members do not count
  for (const [u, path, code] of [[bad, P, 403], [x, P, 404], [a, `${g}/members/${w}`, 404], [a, `${g}/members/${x.id}`, 404]] as [U, string, number][]) for (const meth of ['GET', 'POST']) await u.no(code, meth, path + '/report', meth === 'POST' ? {} : undefined);
  for (const message_id of [other.id, 999999]) await a.no(400, 'POST', P + '/report', { message_id }); await a.no(400, 'POST', P + '/report', { reason: 'x'.repeat(301) });
  s = await a.ok('POST', P + '/report', { reason: 'Insults', message_id: m.id }); assert.deepEqual([s.count, s.mine, s.muted], [1, true, false]); assert.equal((await a.ok('POST', P + '/report', {})).count, 1); // One person only counts once
  await b.ok('POST', P + '/report', {}); assert.equal((await b.ok('DELETE', P + '/report')).count, 1); await b.ok('POST', P + '/report', { reason: 'Spamming' }); const mine = await say(bad); assert.equal(mine.s, 200); assert.equal((await me(bad)).muted, false);
  s = await c.ok('POST', P + '/report', {}); assert.deepEqual([s.muted, s.mutes, s.why], [true, 1, []]); // Ordinary members cannot see the reasons
  // Muted: no text, photos, recordings or pins in the trip chat; reading, deleting my own, expenses and direct messages work as usual
  const no = await say(bad); assert.equal(no.s, 403); assert.match(no.j.error, /muted/); await bad.no(403, 'POST', R + '/image', WEBP, W); await bad.no(403, 'POST', R + '/voice?sec=1', Buffer.from('OggSxxx'), { 'content-type': 'audio/ogg' }); await bad.no(403, 'PUT', `${R}/pins/${other.id}`, {});
  assert.ok((await bad.ok('GET', R + '/messages')).items.length >= 2); await bad.ok('DELETE', `${R}/messages/${mine.j.id}`); await bad.no(403, 'DELETE', `${R}/messages/${m.id}`); await bad.ok('POST', g + '/expenses', { title: 'Dinner', amount: '3', currency: 'MYR', date: '2026-12-25', payer_id: bad.id, users: [bad.id], client_key: 'mute1' }); await bad.ok('POST', `/rooms/${encodeURIComponent(`d:${Math.min(a.id, bad.id)}:${Math.max(a.id, bad.id)}`)}/messages`, { body: 'Direct messages' });
  assert.equal((await b.ok('GET', g)).members.find((k: Member) => k.id === bad.id).muted ? 1 : 0, 1); await a.no(400, 'POST', P + '/report', {});
  // Leaving and joining again does not lift the mute
  await bad.ok('DELETE', `${g}/members/${bad.id}`); await bad.ok('POST', '/join/' + t); assert.equal((await say(bad)).s, 403);
  // Only the owner and those who manage members can lift it and see the reasons, but not who
  for (const u of [b, c]) await u.no(403, 'POST', P + '/unmute'); await x.no(404, 'POST', P + '/unmute'); const why: Why[] = (await a.ok('GET', P + '/report')).why; assert.deepEqual(why.map(k => k.reason).sort(), ['Spamming', 'Insults'].sort()); for (const k of why) assert.deepEqual(Object.keys(k).sort(), ['message_id', 'reason']);
  await o.ok('PUT', `${g}/members/${bad.id}`, { can_members: true }); await bad.no(403, 'POST', P + '/unmute'); await o.ok('PUT', `${g}/members/${bad.id}`, {}); await a.ok('POST', P + '/unmute'); await a.no(400, 'POST', P + '/unmute'); assert.equal((await say(bad)).s, 200);
  // The second time starts from zero; lowering the ratio is checked right away
  assert.equal((await a.ok('GET', P + '/report')).count, 0); await b.ok('POST', P + '/report', {}); await c.ok('POST', P + '/report', {}); assert.equal((await say(bad)).s, 200); await o.ok('PUT', g + '/report-ratio', { ratio: 50 }); assert.equal((await say(bad)).s, 403); assert.equal((await o.ok('GET', P + '/report')).mutes, 2);
  // The owner can be muted too, and cannot lift it alone
  const O = `${g}/members/${o.id}`; await a.ok('POST', O + '/report', {}); await b.ok('POST', O + '/report', {}); assert.equal((await say(o)).s, 403); await o.no(403, 'POST', O + '/unmute'); await a.ok('POST', O + '/unmute'); assert.equal((await say(o)).s, 200);
  // The threshold drops when someone leaves, which can make it count
  await o.ok('POST', P + '/unmute'); await o.ok('PUT', g + '/report-ratio', { ratio: 75 }); await a.ok('POST', P + '/report', {}); await b.ok('POST', P + '/report', {}); assert.equal((await say(bad)).s, 200); await c.ok('DELETE', `${g}/members/${c.id}`); assert.equal((await say(bad)).s, 200); await o.ok('PUT', g + '/report-ratio', { ratio: 60 }); assert.equal((await say(bad)).s, 403);
  // History: the mute is under the muted person without showing who reported; the database knows
  const acts: Activity[] = (await o.ok('GET', g + '/activity?')).items; for (const k of acts.filter(k => k.action === 'member.mute')) assert.deepEqual([k.actor_id === k.entity_id, Object.keys(k.data).sort()], [true, ['count', 'need', 'ratio']]); assert.ok(acts.some(k => k.action === 'member.unmute' && k.actor_id === a.id) && acts.some(k => k.action === 'group.report_ratio')); assert.doesNotMatch(JSON.stringify(acts), /Insults|Spamming/);
  const rows = await db.all<Report>('SELECT reporter_id,message_id,reason,outcome FROM reports WHERE group_id=? AND target_id=? ORDER BY id', G, bad.id); assert.deepEqual(rows.slice(0, 4).map(r => [r.reporter_id, r.message_id, r.reason, r.outcome]), [[a.id, m.id, 'Insults', 'muted'], [b.id, null, '', 'withdrawn'], [b.id, null, 'Spamming', 'muted'], [c.id, null, '', 'muted']]);
});
test('reported messages: hidden and locked together with the mute, as usual before the ratio is reached', async () => {
  const [o, bad, a, b, c] = await Promise.all(['fo', 'fbad', 'fa', 'fb', 'fc'].map(mk)), { G, g, R } = await team(o, [bad, a, b, c]), P = `${g}/members/${bad.id}`, post = async (u: U, v: object) => (await u.ok('POST', R + '/messages', v)).id, list = async (u: U): Promise<RoomData> => (await u.ok('GET', R + '/messages')), one = async (u: U, id: number) => (await list(u)).items.find(m => m.id === id), flags = async (...ids: number[]) => { const l = (await list(c)).items; return ids.map(id => !!l.find(m => m.id === id)!.flagged); };
  const m1 = await post(bad, { body: 'First line' }), m2 = await post(bad, { body: 'Second line' }), m3 = await post(bad, { body: 'Third line' }), m4 = await post(bad, { body: 'Fourth line' }), q = await post(a, { body: 'Replying', reply_to: m1 }), pic = (await bad.ok('POST', R + '/image', WEBP, W)).id; await a.ok('PUT', `${R}/pins/${m1}`, {});
  // 4 people can report, 50%: 2 are needed. Several reports from one person count once; before that nothing is hidden and it can still be deleted
  await a.ok('POST', P + '/report', { message_id: m1, reason: 'Nasty' }); await a.ok('POST', P + '/report', { message_id: m2 }); let s = await a.ok('POST', P + '/report', { message_id: pic }); assert.deepEqual([s.need, s.count, s.muted, s.told.sort((x: number, y: number) => x - y)], [2, 1, false, [m1, m2, pic]]); assert.equal((await a.ok('POST', P + '/report', { message_id: pic })).told.length, 3); assert.deepEqual((await b.ok('GET', P + '/report')).told, []);
  assert.deepEqual(await flags(m1, m2, m3, pic), [false, false, false, false]); assert.equal(!!(await list(b)).pins![0].flagged, false); await bad.ok('DELETE', `${R}/messages/${m2}`); await b.no(400, 'POST', P + '/report', { message_id: m2 });
  // Withdrawn ones do not count; after reporting again, a second person (any message will do) makes it count: muted, hidden and locked at once
  assert.equal((await a.ok('DELETE', P + '/report')).count, 0); await b.ok('POST', P + '/report', {}); assert.deepEqual(await flags(m1, pic), [false, false]); await a.ok('POST', P + '/report', { message_id: m1, reason: 'Nasty' }); assert.equal((await b.ok('GET', P + '/report')).muted, true); assert.deepEqual(await flags(m1, m3, pic), [true, false, false]); // The photo whose report was withdrawn does not count
  for (const u of [o, bad, a, b]) { const l = await list(u); assert.deepEqual([l.items.find(m => m.id === m1)!.flagged, l.items.find(m => m.id === q)!.reply!.flagged, !!l.pins![0].flagged], [true, true, true]); }
  const no = await bad.no(403, 'DELETE', `${R}/messages/${m1}`); assert.match(no.error, /can’t delete|can’t be deleted/); assert.equal((await one(b, m1))!.body, 'First line');
  // Reporting other messages while muted: the same threshold, one person hides nothing, and no second mute
  s = await c.ok('POST', P + '/report', { message_id: pic, reason: 'The photo too' }); assert.deepEqual([s.muted, s.mutes, s.count, s.mine], [true, 1, 1, true]); await c.no(400, 'POST', P + '/report', {}); assert.deepEqual(await flags(pic), [false]); await o.ok('POST', P + '/report', { message_id: pic }); assert.deepEqual(await flags(pic, m3), [true, false]); s = await o.ok('GET', P + '/report'); assert.deepEqual([s.mutes, s.count], [1, 0]); assert.ok(s.why.some((w: Why) => w.reason === 'The photo too' && w.message_id === pic));
  assert.equal(!!(await b.ok('GET', R + '/photos')).items[0].flagged, true); await bad.no(403, 'DELETE', `${R}/messages/${pic}`);
  // After lifting: hidden ones stay hidden and locked; the one below the threshold ends, starts from zero and can be reported again
  await c.ok('POST', P + '/report', { message_id: m3 }); await o.ok('POST', P + '/unmute'); assert.deepEqual(await flags(m1, pic, m3), [true, true, false]); await bad.no(403, 'DELETE', `${R}/messages/${m1}`); s = await c.ok('GET', P + '/report'); assert.deepEqual([s.count, s.mine, s.told], [0, false, [pic]]); assert.equal((await a.ok('POST', P + '/report', { message_id: m1 })).count, 0); // Those that already counted cannot be used again
  // Also hidden when lowering the ratio makes it count
  await o.ok('PUT', g + '/report-ratio', { ratio: 100 }); await c.ok('POST', P + '/report', { message_id: m3 }); await b.ok('POST', P + '/report', { message_id: m4 }); assert.deepEqual(await flags(m3, m4), [false, false]); await o.ok('PUT', g + '/report-ratio', { ratio: 50 }); assert.deepEqual(await flags(m3, m4), [true, true]); assert.equal((await o.ok('GET', P + '/report')).mutes, 2);
  assert.deepEqual((await db.all<Report>('SELECT reporter_id,message_id,outcome FROM reports WHERE group_id=? AND message_id IN (?,?) ORDER BY id', G, pic, m3)).map(r => [r.reporter_id, r.message_id, r.outcome]), [[a.id, pic, 'withdrawn'], [c.id, pic, 'muted'], [o.id, pic, 'muted'], [c.id, m3, 'lapsed'], [c.id, m3, 'muted']]); // The database knows who
});
test('cannot report with too few people', async () => {
  const [o, a] = await Promise.all(['so', 'sa'].map(mk)), { g } = await team(o, [a]); assert.equal((await o.ok('GET', `${g}/members/${a.id}/report`)).enough, false); await o.no(400, 'POST', `${g}/members/${a.id}/report`, {});
});

test('anonymous reviews: everyone sees stars and comments but not who wrote them; the database keeps every version', async () => {
  const [o, t, a, x] = await Promise.all(['vo', 'vt', 'va', 'vx'].map(mk)), one = await team(o, [t, a]), two = await team(t, [x]), P = `${one.g}/members/${t.id}`, get = (u: U) => u.ok('GET', P + '/reviews');
  assert.deepEqual(await get(o), { count: 0, by: [0, 0, 0, 0, 0], avg: null, can: true, mine: null, items: [] }); assert.equal((await get(t)).can, false);
  await t.no(403, 'PUT', P + '/review', { stars: 5 }); await t.no(403, 'DELETE', P + '/review'); await x.no(404, 'PUT', P + '/review', { stars: 1 }); await x.no(404, 'GET', P + '/reviews'); for (const stars of [0, 6, 2.5, '5', null, undefined]) await a.no(400, 'PUT', P + '/review', { stars }); await a.no(400, 'PUT', P + '/review', { stars: 5, body: 'x'.repeat(501) });
  await a.ok('PUT', P + '/review', { stars: 5, body: 'Always on time' }); await o.ok('PUT', P + '/review', { stars: 2, body: '' }); await o.ok('PUT', P + '/review', { stars: 4, body: 'Much better later' }); await o.ok('PUT', P + '/review', { stars: 4, body: 'Much better later' }); await x.ok('PUT', `${two.g}/members/${t.id}/review`, { stars: 3, body: 'From another trip' });
  const r = await get(t); assert.deepEqual([r.count, r.avg, r.by, r.mine], [3, 4, [0, 0, 1, 1, 1], null]); assert.deepEqual(r.items.map((i: Review) => [i.stars, i.body, i.mine]), [[3, 'From another trip', false], [4, 'Much better later', false], [5, 'Always on time', false]]); for (const i of r.items) { assert.deepEqual(Object.keys(i).sort(), ['body', 'day', 'mine', 'stars']); assert.match(i.day, /^\d{4}-\d\d-\d\d$/); }
  assert.deepEqual([(await get(a)).items.map((i: Review) => i.mine), (await get(a)).mine], [[false, false, true], { stars: 5, body: 'Always on time' }]); const m = (await a.ok('GET', one.g)).members.find((k: Member) => k.id === t.id); assert.deepEqual([m.stars, m.rated], [4, 3]); assert.doesNotMatch(JSON.stringify([await t.ok('GET', one.g), await t.ok('GET', one.g + '/activity?'), await t.ok('GET', '/me')]), /Always on time|Much better later|author/);
  await o.ok('DELETE', P + '/review'); assert.deepEqual([(await get(o)).count, (await get(o)).mine], [2, null]); await o.ok('DELETE', P + '/review');
  const rows = await db.all<{ author_id: number; stars: number; body: string; ended_at: number | null }>('SELECT author_id,stars,body,ended_at FROM reviews WHERE target_id=? ORDER BY id', t.id); assert.deepEqual(rows.map(k => [k.author_id, k.stars, k.body, !!k.ended_at]), [[a.id, 5, 'Always on time', false], [o.id, 2, '', true], [o.id, 4, 'Much better later', true], [x.id, 3, 'From another trip', false]]);
  const w = (await o.ok('POST', one.g + '/wards', { name: 'Baby', guardian_id: o.id })).id; await a.no(404, 'PUT', `${one.g}/members/${w}/review`, { stars: 1 }); await t.ok('DELETE', `${one.g}/members/${t.id}`); assert.equal((await get(a)).count, 2); await a.no(404, 'PUT', P + '/review', { stars: 1 }); // Still readable after leaving, but no longer possible to write
});
