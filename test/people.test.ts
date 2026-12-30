// 检举与禁言、匿名评价：门槛算得对，任何回应都看不出是谁做的，资料库查得到
import test from 'node:test';
import assert from 'node:assert/strict';
import { needed } from '../shared/report.ts';
import { makeDb } from '../worker/util.ts';
import type { Activity, Member, RoomData } from '../shared/types.ts';
import { start, type Call, type Res, ZH } from './backend.ts';

const kind = process.env.BACKEND || 'd1'; if (process.env.DB_CONFIG_PEOPLE) process.env.DB_CONFIG = process.env.DB_CONFIG_PEOPLE;
const back = await start(kind, kind === 'd1' ? 3935 : 3934), B = back.url, db = makeDb(back.db); test.after(() => back.stop());
const WEBP = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64'), W = { 'content-type': 'image/webp' };
class U {
  declare id: number; declare c?: string;
  async call(m: string, u: string, body?: object | null, h: Record<string, string> = {}): Promise<Res> { const r = await fetch(B + '/api' + u, { method: m, headers: { cookie: this.c || '', ...(!this.c && ZH), ...h }, body: Buffer.isBuffer(body) ? body as Buffer : body && JSON.stringify(body) }), sc = r.headers.get('set-cookie'); if (sc) this.c = sc.split(';')[0]; return { s: r.status, j: await r.json().catch(() => null) }; }
  async ok(...a: Call): Promise<any> { const r = await this.call(...a); assert.equal(r.s, 200, JSON.stringify([a.slice(0, 2), r])); return r.j; }
  async no(code: number, ...a: Call): Promise<any> { const r = await this.call(...a); assert.equal(r.s, code, JSON.stringify([a.slice(0, 2), r])); return r.j; }
}
const mk = async (id: string) => { const login = 'pp' + id, u = new U(); await u.ok('POST', '/register', { login, name: '名-' + login, password: 'tabi-kaki-1' }); u.id = (await u.ok('GET', '/me')).user.id; return u; };
const team = async (o: U, list: U[]) => { const G = (await o.ok('POST', '/groups', { name: '合艾', base: 'MYR', rates: {}, end_date: '2026-12-31' })).id; await o.ok('POST', `/groups/${G}/invites`, {}); const t = (await o.ok('GET', `/groups/${G}/invites`))[0].link_token; for (const u of list) await u.ok('POST', '/join/' + t); return { G, g: `/groups/${G}`, t, R: `/rooms/${encodeURIComponent('g:' + G)}` }; };
interface Report { reporter_id: number; message_id: number | null; reason: string; outcome: string }
interface Why { message_id: number | null; reason: string }
interface Review { stars: number; body: string; mine: boolean; day: string }

test('门槛：照比例进位，至少两个人', () => {
  for (const [r, v, n] of [[50, 13, 7], [50, 14, 7], [100, 13, 13], [10, 13, 2], [10, 1, 2], [70, 10, 7], [30, 10, 3], [1, 100, 2], [51, 100, 51], [33, 3, 2]]) assert.equal(needed(r, v), n, `${r}% ${v}`);
});

test('检举：达到比例就禁言，解除后可以再被检举', async () => {
  const [o, bad, a, b, c, x] = await Promise.all(['ro', 'rbad', 'ra', 'rb', 'rc', 'rx'].map(mk)), { G, g, R, t } = await team(o, [bad, a, b, c]), P = `${g}/members/${bad.id}`, me = async (u: U) => (await u.ok('GET', g)).me, say = (u: U, body = '话') => u.call('POST', R + '/messages', { body });
  const w = (await o.ok('POST', g + '/wards', { name: '宝宝', guardian_id: o.id })).id; await o.ok('PUT', `${g}/members/${a.id}`, { can_members: true });
  // 比例：预设 50%，每个人都看得到，只有团主能改
  assert.equal((await b.ok('GET', g)).group.report_ratio, 50); for (const u of [a, b]) await u.no(403, 'PUT', g + '/report-ratio', { ratio: 10 }); await x.no(404, 'PUT', g + '/report-ratio', { ratio: 10 }); for (const ratio of [0, 101, 1.5, '50', null, undefined]) await o.no(400, 'PUT', g + '/report-ratio', { ratio });
  await o.ok('PUT', g + '/report-ratio', { ratio: 70 }); assert.equal((await bad.ok('GET', g)).group.report_ratio, 70);
  const m = (await say(bad, '骂人的话')).j, other = (await say(a)).j; let s = await a.ok('GET', P + '/report'); assert.deepEqual([s.ratio, s.voters, s.need, s.count, s.mine, s.muted], [70, 4, 3, 0, false, false]); // 代管成员不算人数
  for (const [u, path, code] of [[bad, P, 403], [x, P, 404], [a, `${g}/members/${w}`, 404], [a, `${g}/members/${x.id}`, 404]] as [U, string, number][]) for (const meth of ['GET', 'POST']) await u.no(code, meth, path + '/report', meth === 'POST' ? {} : undefined);
  for (const message_id of [other.id, 999999]) await a.no(400, 'POST', P + '/report', { message_id }); await a.no(400, 'POST', P + '/report', { reason: 'x'.repeat(301) });
  s = await a.ok('POST', P + '/report', { reason: '骂人', message_id: m.id }); assert.deepEqual([s.count, s.mine, s.muted], [1, true, false]); assert.equal((await a.ok('POST', P + '/report', {})).count, 1); // 同一个人只算一次
  await b.ok('POST', P + '/report', {}); assert.equal((await b.ok('DELETE', P + '/report')).count, 1); await b.ok('POST', P + '/report', { reason: '洗版' }); const mine = await say(bad); assert.equal(mine.s, 200); assert.equal((await me(bad)).muted, false);
  s = await c.ok('POST', P + '/report', {}); assert.deepEqual([s.muted, s.mutes, s.why], [true, 1, []]); // 一般团员看不到理由
  // 禁言：群聊的文字、图片、录音、钉选都不行；看讯息、删自己的、记账、私讯照常
  const no = await say(bad); assert.equal(no.s, 403); assert.match(no.j.error, /禁言/); await bad.no(403, 'POST', R + '/image', WEBP, W); await bad.no(403, 'POST', R + '/voice?sec=1', Buffer.from('OggSxxx'), { 'content-type': 'audio/ogg' }); await bad.no(403, 'PUT', `${R}/pins/${other.id}`, {});
  assert.ok((await bad.ok('GET', R + '/messages')).items.length >= 2); await bad.ok('DELETE', `${R}/messages/${mine.j.id}`); await bad.no(403, 'DELETE', `${R}/messages/${m.id}`); await bad.ok('POST', g + '/expenses', { title: '晚餐', amount: '3', currency: 'MYR', date: '2026-12-25', payer_id: bad.id, users: [bad.id], client_key: 'mute1' }); await bad.ok('POST', `/rooms/${encodeURIComponent(`d:${Math.min(a.id, bad.id)}:${Math.max(a.id, bad.id)}`)}/messages`, { body: '私讯' });
  assert.equal((await b.ok('GET', g)).members.find((k: Member) => k.id === bad.id).muted ? 1 : 0, 1); await a.no(400, 'POST', P + '/report', {});
  // 退团再加入也还是禁言
  await bad.ok('DELETE', `${g}/members/${bad.id}`); await bad.ok('POST', '/join/' + t); assert.equal((await say(bad)).s, 403);
  // 只有团主与管理组员能解除，也看得到理由，但看不到是谁
  for (const u of [b, c]) await u.no(403, 'POST', P + '/unmute'); await x.no(404, 'POST', P + '/unmute'); const why: Why[] = (await a.ok('GET', P + '/report')).why; assert.deepEqual(why.map(k => k.reason).sort(), ['洗版', '骂人'].sort()); for (const k of why) assert.deepEqual(Object.keys(k).sort(), ['message_id', 'reason']);
  await o.ok('PUT', `${g}/members/${bad.id}`, { can_members: true }); await bad.no(403, 'POST', P + '/unmute'); await o.ok('PUT', `${g}/members/${bad.id}`, {}); await a.ok('POST', P + '/unmute'); await a.no(400, 'POST', P + '/unmute'); assert.equal((await say(bad)).s, 200);
  // 第二次：从零开始算；调低比例时立刻重算
  assert.equal((await a.ok('GET', P + '/report')).count, 0); await b.ok('POST', P + '/report', {}); await c.ok('POST', P + '/report', {}); assert.equal((await say(bad)).s, 200); await o.ok('PUT', g + '/report-ratio', { ratio: 50 }); assert.equal((await say(bad)).s, 403); assert.equal((await o.ok('GET', P + '/report')).mutes, 2);
  // 团主也会被禁言，而且不能自己解除
  const O = `${g}/members/${o.id}`; await a.ok('POST', O + '/report', {}); await b.ok('POST', O + '/report', {}); assert.equal((await say(o)).s, 403); await o.no(403, 'POST', O + '/unmute'); await a.ok('POST', O + '/unmute'); assert.equal((await say(o)).s, 200);
  // 有人离团后门槛变低，也会成立
  await o.ok('POST', P + '/unmute'); await o.ok('PUT', g + '/report-ratio', { ratio: 75 }); await a.ok('POST', P + '/report', {}); await b.ok('POST', P + '/report', {}); assert.equal((await say(bad)).s, 200); await c.ok('DELETE', `${g}/members/${c.id}`); assert.equal((await say(bad)).s, 200); await o.ok('PUT', g + '/report-ratio', { ratio: 60 }); assert.equal((await say(bad)).s, 403);
  // 时间线：禁言记在本人名下，看不出是谁检举；资料库查得到
  const acts: Activity[] = (await o.ok('GET', g + '/activity?')).items; for (const k of acts.filter(k => k.action === 'member.mute')) assert.deepEqual([k.actor_id === k.entity_id, Object.keys(k.data).sort()], [true, ['count', 'need', 'ratio']]); assert.ok(acts.some(k => k.action === 'member.unmute' && k.actor_id === a.id) && acts.some(k => k.action === 'group.report_ratio')); assert.doesNotMatch(JSON.stringify(acts), /骂人|洗版/);
  const rows = await db.all<Report>('SELECT reporter_id,message_id,reason,outcome FROM reports WHERE group_id=? AND target_id=? ORDER BY id', G, bad.id); assert.deepEqual(rows.slice(0, 4).map(r => [r.reporter_id, r.message_id, r.reason, r.outcome]), [[a.id, m.id, '骂人', 'muted'], [b.id, null, '', 'withdrawn'], [b.id, null, '洗版', 'muted'], [c.id, null, '', 'muted']]);
});
test('被检举的讯息：跟禁言同时遮住、不能删；没达到比例之前照常', async () => {
  const [o, bad, a, b, c] = await Promise.all(['fo', 'fbad', 'fa', 'fb', 'fc'].map(mk)), { G, g, R } = await team(o, [bad, a, b, c]), P = `${g}/members/${bad.id}`, post = async (u: U, v: object) => (await u.ok('POST', R + '/messages', v)).id, list = async (u: U): Promise<RoomData> => (await u.ok('GET', R + '/messages')), one = async (u: U, id: number) => (await list(u)).items.find(m => m.id === id), flags = async (...ids: number[]) => { const l = (await list(c)).items; return ids.map(id => !!l.find(m => m.id === id)!.flagged); };
  const m1 = await post(bad, { body: '第一句' }), m2 = await post(bad, { body: '第二句' }), m3 = await post(bad, { body: '第三句' }), m4 = await post(bad, { body: '第四句' }), q = await post(a, { body: '回你', reply_to: m1 }), pic = (await bad.ok('POST', R + '/image', WEBP, W)).id; await a.ok('PUT', `${R}/pins/${m1}`, {});
  // 4 位可以检举的人、50%：要 2 人。同一个人检举几则都只算一个，还没达到就不遮、本人也还能删
  await a.ok('POST', P + '/report', { message_id: m1, reason: '难听' }); await a.ok('POST', P + '/report', { message_id: m2 }); let s = await a.ok('POST', P + '/report', { message_id: pic }); assert.deepEqual([s.need, s.count, s.muted, s.told.sort((x: number, y: number) => x - y)], [2, 1, false, [m1, m2, pic]]); assert.equal((await a.ok('POST', P + '/report', { message_id: pic })).told.length, 3); assert.deepEqual((await b.ok('GET', P + '/report')).told, []);
  assert.deepEqual(await flags(m1, m2, m3, pic), [false, false, false, false]); assert.equal(!!(await list(b)).pins![0].flagged, false); await bad.ok('DELETE', `${R}/messages/${m2}`); await b.no(400, 'POST', P + '/report', { message_id: m2 });
  // 撤回就不算；重新检举后，第二个人（不必是同一则）让它成立：禁言、遮住、不能删同时发生
  assert.equal((await a.ok('DELETE', P + '/report')).count, 0); await b.ok('POST', P + '/report', {}); assert.deepEqual(await flags(m1, pic), [false, false]); await a.ok('POST', P + '/report', { message_id: m1, reason: '难听' }); assert.equal((await b.ok('GET', P + '/report')).muted, true); assert.deepEqual(await flags(m1, m3, pic), [true, false, false]); // 撤回过的那则图不算
  for (const u of [o, bad, a, b]) { const l = await list(u); assert.deepEqual([l.items.find(m => m.id === m1)!.flagged, l.items.find(m => m.id === q)!.reply!.flagged, !!l.pins![0].flagged], [true, true, true]); }
  const no = await bad.no(403, 'DELETE', `${R}/messages/${m1}`); assert.match(no.error, /不能删除/); assert.equal((await one(b, m1))!.body, '第一句');
  // 禁言中再检举其他讯息：同一个门槛，一个人不会遮掉，也不重复禁言
  s = await c.ok('POST', P + '/report', { message_id: pic, reason: '图也不行' }); assert.deepEqual([s.muted, s.mutes, s.count, s.mine], [true, 1, 1, true]); await c.no(400, 'POST', P + '/report', {}); assert.deepEqual(await flags(pic), [false]); await o.ok('POST', P + '/report', { message_id: pic }); assert.deepEqual(await flags(pic, m3), [true, false]); s = await o.ok('GET', P + '/report'); assert.deepEqual([s.mutes, s.count], [1, 0]); assert.ok(s.why.some((w: Why) => w.reason === '图也不行' && w.message_id === pic));
  assert.equal(!!(await b.ok('GET', R + '/photos')).items[0].flagged, true); await bad.no(403, 'DELETE', `${R}/messages/${pic}`);
  // 解除后：遮住的还是遮住、不能删；没达到的那则结束，从零开始算，可以重新检举
  await c.ok('POST', P + '/report', { message_id: m3 }); await o.ok('POST', P + '/unmute'); assert.deepEqual(await flags(m1, pic, m3), [true, true, false]); await bad.no(403, 'DELETE', `${R}/messages/${m1}`); s = await c.ok('GET', P + '/report'); assert.deepEqual([s.count, s.mine, s.told], [0, false, [pic]]); assert.equal((await a.ok('POST', P + '/report', { message_id: m1 })).count, 0); // 已经成立过的不能再拿来算
  // 调低比例让它成立时也一起遮住
  await o.ok('PUT', g + '/report-ratio', { ratio: 100 }); await c.ok('POST', P + '/report', { message_id: m3 }); await b.ok('POST', P + '/report', { message_id: m4 }); assert.deepEqual(await flags(m3, m4), [false, false]); await o.ok('PUT', g + '/report-ratio', { ratio: 50 }); assert.deepEqual(await flags(m3, m4), [true, true]); assert.equal((await o.ok('GET', P + '/report')).mutes, 2);
  assert.deepEqual((await db.all<Report>('SELECT reporter_id,message_id,outcome FROM reports WHERE group_id=? AND message_id IN (?,?) ORDER BY id', G, pic, m3)).map(r => [r.reporter_id, r.message_id, r.outcome]), [[a.id, pic, 'withdrawn'], [c.id, pic, 'muted'], [o.id, pic, 'muted'], [c.id, m3, 'lapsed'], [c.id, m3, 'muted']]); // 资料库查得到是谁
});
test('人太少时不能检举', async () => {
  const [o, a] = await Promise.all(['so', 'sa'].map(mk)), { g } = await team(o, [a]); assert.equal((await o.ok('GET', `${g}/members/${a.id}/report`)).enough, false); await o.no(400, 'POST', `${g}/members/${a.id}/report`, {});
});

test('匿名评价：大家看得到星等与评论，看不出是谁写的；资料库留着每一版', async () => {
  const [o, t, a, x] = await Promise.all(['vo', 'vt', 'va', 'vx'].map(mk)), one = await team(o, [t, a]), two = await team(t, [x]), P = `${one.g}/members/${t.id}`, get = (u: U) => u.ok('GET', P + '/reviews');
  assert.deepEqual(await get(o), { count: 0, by: [0, 0, 0, 0, 0], avg: null, can: true, mine: null, items: [] }); assert.equal((await get(t)).can, false);
  await t.no(403, 'PUT', P + '/review', { stars: 5 }); await t.no(403, 'DELETE', P + '/review'); await x.no(404, 'PUT', P + '/review', { stars: 1 }); await x.no(404, 'GET', P + '/reviews'); for (const stars of [0, 6, 2.5, '5', null, undefined]) await a.no(400, 'PUT', P + '/review', { stars }); await a.no(400, 'PUT', P + '/review', { stars: 5, body: 'x'.repeat(501) });
  await a.ok('PUT', P + '/review', { stars: 5, body: '很准时' }); await o.ok('PUT', P + '/review', { stars: 2, body: '' }); await o.ok('PUT', P + '/review', { stars: 4, body: '后来好多了' }); await o.ok('PUT', P + '/review', { stars: 4, body: '后来好多了' }); await x.ok('PUT', `${two.g}/members/${t.id}/review`, { stars: 3, body: '别团写的' });
  const r = await get(t); assert.deepEqual([r.count, r.avg, r.by, r.mine], [3, 4, [0, 0, 1, 1, 1], null]); assert.deepEqual(r.items.map((i: Review) => [i.stars, i.body, i.mine]), [[3, '别团写的', false], [4, '后来好多了', false], [5, '很准时', false]]); for (const i of r.items) { assert.deepEqual(Object.keys(i).sort(), ['body', 'day', 'mine', 'stars']); assert.match(i.day, /^\d{4}-\d\d-\d\d$/); }
  assert.deepEqual([(await get(a)).items.map((i: Review) => i.mine), (await get(a)).mine], [[false, false, true], { stars: 5, body: '很准时' }]); const m = (await a.ok('GET', one.g)).members.find((k: Member) => k.id === t.id); assert.deepEqual([m.stars, m.rated], [4, 3]); assert.doesNotMatch(JSON.stringify([await t.ok('GET', one.g), await t.ok('GET', one.g + '/activity?'), await t.ok('GET', '/me')]), /很准时|后来好多了|author/);
  await o.ok('DELETE', P + '/review'); assert.deepEqual([(await get(o)).count, (await get(o)).mine], [2, null]); await o.ok('DELETE', P + '/review');
  const rows = await db.all<{ author_id: number; stars: number; body: string; ended_at: number | null }>('SELECT author_id,stars,body,ended_at FROM reviews WHERE target_id=? ORDER BY id', t.id); assert.deepEqual(rows.map(k => [k.author_id, k.stars, k.body, !!k.ended_at]), [[a.id, 5, '很准时', false], [o.id, 2, '', true], [o.id, 4, '后来好多了', true], [x.id, 3, '别团写的', false]]);
  const w = (await o.ok('POST', one.g + '/wards', { name: '宝宝', guardian_id: o.id })).id; await a.no(404, 'PUT', `${one.g}/members/${w}/review`, { stars: 1 }); await t.ok('DELETE', `${one.g}/members/${t.id}`); assert.equal((await get(a)).count, 2); await a.no(404, 'PUT', P + '/review', { stars: 1 }); // 离团后还翻得到，但不能再写
});
