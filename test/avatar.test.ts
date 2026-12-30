// Avatars: only square WebP; a new one deletes the old file; only people who can see the name can see it
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Dm, Member } from '../shared/types.ts';
import { start, type Call, type Res } from './backend.ts';

const kind = process.env.BACKEND || 'd1'; if (process.env.DB_CONFIG_AVATAR) process.env.DB_CONFIG = process.env.DB_CONFIG_AVATAR;
const back = await start(kind, kind === 'd1' ? 3947 : 3946), B = back.url; test.after(() => back.stop());
const W = { 'content-type': 'image/webp' }, ONE = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64');
const size = (w: number, h: number, tail = 0) => { const b = Buffer.concat([ONE, Buffer.alloc(tail)]); b.writeUInt16LE(w, 26); b.writeUInt16LE(h, 28); b.writeUInt32LE(b.length - 8, 4); return b; };
// Which avatar files are in the storage now
const files = async () => kind === 'd1' ? (await back.env!.FILES.list({ prefix: 'avatar/' })).objects.map(o => o.key.slice(7, -5)) : fs.readdirSync(path.join(back.dir, 'avatar')).map(f => f.slice(0, -5));
class U {
  declare id: number; declare c?: string;
  async call(m: string, u: string, body?: object | null, h: Record<string, string> = {}): Promise<Res & { b: Buffer; h: Headers }> { const r = await fetch(B + '/api' + u, { method: m, headers: { cookie: this.c || '', ...h }, body: Buffer.isBuffer(body) ? body as Buffer : body && JSON.stringify(body) }), sc = r.headers.get('set-cookie'); if (sc) this.c = sc.split(';')[0]; const b = Buffer.from(await r.arrayBuffer()); let j = null; try { j = JSON.parse(String(b)); } catch { /* not JSON */ } return { s: r.status, j, b, h: r.headers }; }
  async ok(...a: Call): Promise<any> { const r = await this.call(...a); assert.equal(r.s, 200, JSON.stringify([a.slice(0, 2), r.s, r.j])); return r.j; }
  async no(code: number, ...a: Call): Promise<void> { const r = await this.call(...a); assert.equal(r.s, code, JSON.stringify([a.slice(0, 2), r.s, r.j])); }
}
const P = 'tabi-kaki-1', mk = async (id: string) => { const login = 'av' + id, u = new U(); await u.ok('POST', '/register', { login, name: 'Name-' + login, password: P }); u.id = (await u.ok('GET', '/me')).user.id; return u; };
const [o, m, x, s] = [await mk('o'), await mk('m'), await mk('x'), await mk('s')], G = (await o.ok('POST', '/groups', { name: 'Hat Yai', base: 'MYR', rates: {}, end_date: '2026-12-31' })).id;
await o.ok('POST', `/groups/${G}/invites`, {}); { const t = (await o.ok('GET', `/groups/${G}/invites`))[0].link_token; for (const u of [m, x]) await u.ok('POST', '/join/' + t); }
const put = (u: U, b = size(256, 256)) => u.ok('POST', '/me/avatar', b, W), mine = async (u: U) => (await u.ok('GET', '/me')).user.avatar, seen = async (u: U, id: number) => (await u.ok('GET', `/groups/${G}`)).members.find((p: Member) => p.id === id)?.avatar;

test('only square WebP of at most 512', async () => {
  assert.equal(await mine(o), null); assert.equal(await seen(m, o.id), null);
  for (const [n, b] of [['not a picture', Buffer.from('<svg onload=alert(1)>'.repeat(5))], ['not square', size(256, 200)], ['too large', size(600, 600)], ['file too large', size(256, 256, 3e5)], ['empty', Buffer.alloc(0)], ['cut off', size(256, 256).subarray(0, 20)]]) assert.equal((await o.call('POST', '/me/avatar', b, W)).s, 400, n);
  await new U().no(401, 'POST', '/me/avatar', size(256, 256), W); assert.deepEqual(await files(), []); assert.equal(await mine(o), null);
});

test('a new one: the old file is gone right away, the old address stops working, and it does not go to trash', async () => {
  const a = (await put(o)).avatar, one = size(256, 256); assert.equal(await mine(o), a); assert.equal(await seen(m, o.id), a); assert.deepEqual(await files(), [a]);
  const r = await m.call('GET', `/avatar/${o.id}/${a}`); assert.equal(r.s, 200); assert.ok(r.b.equals(one)); assert.equal(r.h.get('content-type'), 'image/webp'); assert.equal(r.h.get('cache-control'), 'no-store');
  const other = (await put(m)).avatar, b = (await put(o, size(128, 128))).avatar; assert.notEqual(a, b); assert.deepEqual((await files()).sort(), [b, other].sort(), 'the old file is still there');
  await m.no(404, 'GET', `/avatar/${o.id}/${a}`); assert.ok((await m.call('GET', `/avatar/${o.id}/${b}`)).b.equals(size(128, 128)));
  await m.no(404, 'GET', `/avatar/${m.id}/${b}`); assert.deepEqual(await back.rows('SELECT file FROM trash'), []); // The id has to match the person
  // Sent many times at once, only one file is left in the end
  await Promise.all([1, 2, 3, 4].map(() => put(o))); assert.deepEqual((await files()).sort(), [await mine(o), other].sort());
});

test('strangers cannot see it; people who left cannot see others; after removing it the initials are back', async () => {
  const v = await mine(o), url = `/avatar/${o.id}/${v}`; await x.ok('GET', `/groups/${G}`); assert.equal((await x.call('GET', url)).s, 200);
  await s.no(404, 'GET', url); await new U().no(401, 'GET', url); await s.no(404, 'GET', `/avatar/${o.id}/null`); await s.no(404, 'GET', `/avatar/${s.id}/null`); await m.no(404, 'GET', `/avatar/${o.id}/${encodeURIComponent('../photos/x')}`);
  const xv = (await put(x)).avatar; await o.ok('DELETE', `/groups/${G}/members/${x.id}`); await x.no(404, 'GET', url); assert.equal((await o.call('GET', `/avatar/${x.id}/${xv}`)).s, 200); // People who left are still visible in the history
  await o.ok('DELETE', '/me/avatar'); await o.ok('DELETE', '/me/avatar'); assert.equal(await mine(o), null); assert.equal(await seen(m, o.id), null); await m.no(404, 'GET', url); assert.ok(!(await files()).includes(v));
});

test('direct messages: people who have talked can still see each other after sharing no trip', async () => {
  const mv = await mine(m), room = `/rooms/${encodeURIComponent('d:' + [o.id, m.id].sort((a, b) => a - b).join(':'))}`; assert.equal((await o.ok('GET', room + '/messages')).peer.avatar, mv, 'the avatar is known even before talking'); await o.ok('POST', room + '/messages', { body: 'Morning' });
  await o.ok('DELETE', `/groups/${G}/members/${m.id}`); assert.equal((await o.ok('GET', '/me')).dms.find((d: Dm) => d.user_id === m.id).avatar, mv); assert.equal((await o.call('GET', `/avatar/${m.id}/${mv}`)).s, 200); await x.no(404, 'GET', `/avatar/${m.id}/${mv}`);
});

test('deleting the account deletes the avatar file too', async () => {
  const v = await mine(x); assert.ok((await files()).includes(v)); const { step } = await x.ok('POST', '/me/delete/check', { password: P }); await x.ok('POST', '/me/delete', { step, login: 'avx' });
  assert.ok(!(await files()).includes(v)); assert.equal((await back.rows<{ avatar: string | null }>(`SELECT avatar FROM users WHERE id=${x.id}`))[0].avatar, null);
});
