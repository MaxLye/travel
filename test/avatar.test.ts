// 头像：只收正方形的 WebP；换新的就把旧档删掉；看得到名字的人才看得到
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Dm, Member } from '../shared/types.ts';
import { start, type Call, type Res, ZH } from './backend.ts';

const kind = process.env.BACKEND || 'd1'; if (process.env.DB_CONFIG_AVATAR) process.env.DB_CONFIG = process.env.DB_CONFIG_AVATAR;
const back = await start(kind, kind === 'd1' ? 3947 : 3946), B = back.url; test.after(() => back.stop());
const W = { 'content-type': 'image/webp' }, ONE = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64');
const size = (w: number, h: number, tail = 0) => { const b = Buffer.concat([ONE, Buffer.alloc(tail)]); b.writeUInt16LE(w, 26); b.writeUInt16LE(h, 28); b.writeUInt32LE(b.length - 8, 4); return b; };
// 储存的地方现在有哪些头像档
const files = async () => kind === 'd1' ? (await back.env!.FILES.list({ prefix: 'avatar/' })).objects.map(o => o.key.slice(7, -5)) : fs.readdirSync(path.join(back.dir, 'avatar')).map(f => f.slice(0, -5));
class U {
  declare id: number; declare c?: string;
  async call(m: string, u: string, body?: object | null, h: Record<string, string> = {}): Promise<Res & { b: Buffer; h: Headers }> { const r = await fetch(B + '/api' + u, { method: m, headers: { cookie: this.c || '', ...(!this.c && ZH), ...h }, body: Buffer.isBuffer(body) ? body as Buffer : body && JSON.stringify(body) }), sc = r.headers.get('set-cookie'); if (sc) this.c = sc.split(';')[0]; const b = Buffer.from(await r.arrayBuffer()); let j = null; try { j = JSON.parse(String(b)); } catch { /* 不是 JSON */ } return { s: r.status, j, b, h: r.headers }; }
  async ok(...a: Call): Promise<any> { const r = await this.call(...a); assert.equal(r.s, 200, JSON.stringify([a.slice(0, 2), r.s, r.j])); return r.j; }
  async no(code: number, ...a: Call): Promise<void> { const r = await this.call(...a); assert.equal(r.s, code, JSON.stringify([a.slice(0, 2), r.s, r.j])); }
}
const P = 'tabi-kaki-1', mk = async (id: string) => { const login = 'av' + id, u = new U(); await u.ok('POST', '/register', { login, name: '名-' + login, password: P }); u.id = (await u.ok('GET', '/me')).user.id; return u; };
const [o, m, x, s] = [await mk('o'), await mk('m'), await mk('x'), await mk('s')], G = (await o.ok('POST', '/groups', { name: '合艾', base: 'MYR', rates: {}, end_date: '2026-12-31' })).id;
await o.ok('POST', `/groups/${G}/invites`, {}); { const t = (await o.ok('GET', `/groups/${G}/invites`))[0].link_token; for (const u of [m, x]) await u.ok('POST', '/join/' + t); }
const put = (u: U, b = size(256, 256)) => u.ok('POST', '/me/avatar', b, W), mine = async (u: U) => (await u.ok('GET', '/me')).user.avatar, seen = async (u: U, id: number) => (await u.ok('GET', `/groups/${G}`)).members.find((p: Member) => p.id === id)?.avatar;

test('只收正方形、不超过 512 的 WebP', async () => {
  assert.equal(await mine(o), null); assert.equal(await seen(m, o.id), null);
  for (const [n, b] of [['不是图片', Buffer.from('<svg onload=alert(1)>'.repeat(5))], ['不是正方形', size(256, 200)], ['太大', size(600, 600)], ['档案太大', size(256, 256, 3e5)], ['空的', Buffer.alloc(0)], ['截断', size(256, 256).subarray(0, 20)]]) assert.equal((await o.call('POST', '/me/avatar', b, W)).s, 400, n);
  await new U().no(401, 'POST', '/me/avatar', size(256, 256), W); assert.deepEqual(await files(), []); assert.equal(await mine(o), null);
});

test('换新的：旧档马上不见，旧网址没用了，也不进 trash', async () => {
  const a = (await put(o)).avatar, one = size(256, 256); assert.equal(await mine(o), a); assert.equal(await seen(m, o.id), a); assert.deepEqual(await files(), [a]);
  const r = await m.call('GET', `/avatar/${o.id}/${a}`); assert.equal(r.s, 200); assert.ok(r.b.equals(one)); assert.equal(r.h.get('content-type'), 'image/webp'); assert.equal(r.h.get('cache-control'), 'no-store');
  const other = (await put(m)).avatar, b = (await put(o, size(128, 128))).avatar; assert.notEqual(a, b); assert.deepEqual((await files()).sort(), [b, other].sort(), '旧档还在');
  await m.no(404, 'GET', `/avatar/${o.id}/${a}`); assert.ok((await m.call('GET', `/avatar/${o.id}/${b}`)).b.equals(size(128, 128)));
  await m.no(404, 'GET', `/avatar/${m.id}/${b}`); assert.deepEqual(await back.rows('SELECT file FROM trash'), []); // 编号要对得上那个人
  // 同时送很多次，最后还是只剩一个档
  await Promise.all([1, 2, 3, 4].map(() => put(o))); assert.deepEqual((await files()).sort(), [await mine(o), other].sort());
});

test('外人看不到；离团的人看不到别人的；移除后回到缩写', async () => {
  const v = await mine(o), url = `/avatar/${o.id}/${v}`; await x.ok('GET', `/groups/${G}`); assert.equal((await x.call('GET', url)).s, 200);
  await s.no(404, 'GET', url); await new U().no(401, 'GET', url); await s.no(404, 'GET', `/avatar/${o.id}/null`); await s.no(404, 'GET', `/avatar/${s.id}/null`); await m.no(404, 'GET', `/avatar/${o.id}/${encodeURIComponent('../photos/x')}`);
  const xv = (await put(x)).avatar; await o.ok('DELETE', `/groups/${G}/members/${x.id}`); await x.no(404, 'GET', url); assert.equal((await o.call('GET', `/avatar/${x.id}/${xv}`)).s, 200); // 时间线里还看得到离开的人
  await o.ok('DELETE', '/me/avatar'); await o.ok('DELETE', '/me/avatar'); assert.equal(await mine(o), null); assert.equal(await seen(m, o.id), null); await m.no(404, 'GET', url); assert.ok(!(await files()).includes(v));
});

test('私讯：不同团了，聊过的人还是看得到', async () => {
  const mv = await mine(m), room = `/rooms/${encodeURIComponent('d:' + [o.id, m.id].sort((a, b) => a - b).join(':'))}`; assert.equal((await o.ok('GET', room + '/messages')).peer.avatar, mv, '还没聊过，也知道对方的头像'); await o.ok('POST', room + '/messages', { body: '早' });
  await o.ok('DELETE', `/groups/${G}/members/${m.id}`); assert.equal((await o.ok('GET', '/me')).dms.find((d: Dm) => d.user_id === m.id).avatar, mv); assert.equal((await o.call('GET', `/avatar/${m.id}/${mv}`)).s, 200); await x.no(404, 'GET', `/avatar/${m.id}/${mv}`);
});

test('删除账号：头像档一起删掉', async () => {
  const v = await mine(x); assert.ok((await files()).includes(v)); const { step } = await x.ok('POST', '/me/delete/check', { password: P }); await x.ok('POST', '/me/delete', { step, login: 'avx' });
  assert.ok(!(await files()).includes(v)); assert.equal((await back.rows<{ avatar: string | null }>(`SELECT avatar FROM users WHERE id=${x.id}`))[0].avatar, null);
});
