import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { start, type Res } from './backend.ts';
import { base32, codeAt, matchStep, stepOf, unbase32 } from '../worker/totp.ts';

const kind = process.env.BACKEND || 'd1';
if (process.env.DB_CONFIG_SECURITY) process.env.DB_CONFIG = process.env.DB_CONFIG_SECURITY;
const back = await start(kind, kind === 'd1' ? 3965 : 3964), B = back.url.replace('127.0.0.1', 'localhost');
test.after(() => back.stop());

class U {
  declare c?: string;
  async call(m: string, u: string, body?: object | null): Promise<Res & { sc: string | null }> { const r = await fetch(B + '/api' + u, { method: m, headers: { cookie: this.c || '' }, body: body && JSON.stringify(body) }), sc = r.headers.get('set-cookie'); if (sc) this.c = sc.split(';')[0]; return { s: r.status, j: await r.json(), sc }; }
  async ok(...a: Parameters<U['call']>): Promise<any> { const r = await this.call(...a); assert.equal(r.s, 200, JSON.stringify([a, r])); return r.j; }
  async no(code: number, ...a: Parameters<U['call']>): Promise<void> { const r = await this.call(...a); assert.equal(r.s, code, JSON.stringify([a, r])); assert.ok(!r.sc, 'a failure must not sign anyone in'); }
}
const P = 'tabi-kaki-1', b64 = (b: string | Uint8Array) => Buffer.from(b).toString('base64url'), sha = (b: string | Uint8Array) => crypto.createHash('sha256').update(b).digest();
const reg = async (login: string) => { const u = new U(); await u.ok('POST', '/register', { login, name: login, password: P }); return u; };

// A passkey device in software (only the parts the tests need)
type Cbor = number | string | Buffer | Map<Cbor, Cbor>;
const cbor = (v: Cbor): Buffer => {
  const head = (t: number, n: number) => n < 24 ? Buffer.from([t << 5 | n]) : n < 256 ? Buffer.from([t << 5 | 24, n]) : Buffer.from([t << 5 | 25, n >> 8, n & 255]);
  if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (typeof v === 'string') return Buffer.concat([head(3, Buffer.byteLength(v)), Buffer.from(v)]);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, (v as Buffer).length), v]);
  return Buffer.concat([head(5, (v as Map<Cbor, Cbor>).size), ...[...v as Map<Cbor, Cbor>].flatMap(([a, b]) => [cbor(a), cbor(b)])]);
};
interface Fake { rp?: string; flags?: number; origin?: string; count?: number; priv?: crypto.KeyObject } // Where to go wrong on purpose
class Key {
  declare priv: crypto.KeyObject; declare jwk: crypto.JsonWebKey; declare id: Buffer; declare n: number;
  constructor() { const k = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }); this.priv = k.privateKey; this.jwk = k.publicKey.export({ format: 'jwk' }); this.id = crypto.randomBytes(32); this.n = 0; }
  auth(rp: string, flags: number, extra = Buffer.alloc(0)) { const n = Buffer.alloc(4); n.writeUInt32BE(this.n); return Buffer.concat([sha(rp), Buffer.from([flags]), n, extra]); }
  client(type: string, challenge: string, origin: string) { return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false })); }
  create({ challenge, rp }: { challenge: string; rp: { id: string } }, x: Fake = {}) {
    const xy = (k: 'x' | 'y') => Buffer.from(this.jwk[k], 'base64url'), cose = cbor(new Map([[1, 2], [3, -7], [-1, 1], [-2, xy('x')], [-3, xy('y')]]));
    const a = this.auth(x.rp || rp.id, x.flags ?? 0x45, Buffer.concat([Buffer.alloc(16), Buffer.from([0, 32]), this.id, cose]));
    return { id: b64(this.id), rawId: b64(this.id), type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: b64(this.client('webauthn.create', challenge, x.origin || B)), attestationObject: b64(cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', a]]))), transports: ['internal', '<x>'] } };
  }
  get({ challenge, rpId }: { challenge: string; rpId: string }, x: Fake = {}) {
    if (x.count) this.n = x.count; else this.n++;
    const a = this.auth(x.rp || rpId, x.flags ?? 0x05), c = this.client('webauthn.get', challenge, x.origin || B);
    return { id: b64(this.id), rawId: b64(this.id), type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: b64(c), authenticatorData: b64(a), signature: b64(crypto.sign('sha256', Buffer.concat([a, sha(c)]), x.priv || this.priv)) } };
  }
}

test('working out codes (the standard examples in RFC 6238)', () => {
  const s = base32(Buffer.from('12345678901234567890')); assert.equal(s, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  for (const [t, c] of [[59, '287082'], [1111111109, '081804'], [1111111111, '050471'], [1234567890, '005924'], [2000000000, '279037'], [20000000000, '353130']] as [number, string][]) assert.equal(codeAt(s, stepOf(t * 1000)), c);
  for (let i = 0; i < 50; i++) { const b = crypto.randomBytes(20); assert.deepEqual(unbase32(base32(b)), b); }
  assert.equal(matchStep(s, '287082', 89e3), 1); assert.equal(matchStep(s, '287082', 120e3), null);
});

test('Two-step verification', async () => {
  const a = await reg('amy'), login = async () => { const r = await new U().call('POST', '/login', { login: 'amy', password: P }); assert.ok(r.j.twofa && !r.sc); return r.j.step; };
  assert.deepEqual(await a.ok('GET', '/me/security'), { twofa: false, recovery_left: 0, passkeys: [] });
  await a.no(403, 'POST', '/me/2fa/setup', { password: 'wrong' }); await a.no(400, 'POST', '/me/2fa/enable', { code: '123456' }); await a.no(400, 'POST', '/me/2fa/recovery', { password: P });
  const { secret, uri } = await a.ok('POST', '/me/2fa/setup', { password: P }); assert.ok(uri.includes('secret=' + secret) && uri.includes('localhost'));
  await new U().ok('POST', '/login', { login: 'amy', password: P }); // Signing in works as usual until it is confirmed
  const at = (d: number) => codeAt(secret, stepOf(Date.now()) + d);
  await a.no(400, 'POST', '/me/2fa/enable', { code: '000000' === at(0) ? '000001' : '000000' });
  const first = at(-1), { codes } = await a.ok('POST', '/me/2fa/enable', { code: first }); assert.equal(new Set(codes).size, 10); for (const x of codes) assert.match(x, /^[a-z2-7]{5}-[a-z2-7]{5}$/);
  await a.no(409, 'POST', '/me/2fa/setup', { password: P });
  const db = JSON.stringify(await back.rows('SELECT * FROM recovery_codes')); for (const x of codes) assert.ok(!db.includes(x) && !db.includes(x.replace('-', '')));
  // The password alone is not enough; a used code does not work again
  const s = await login(), n = new U(); await n.no(401, 'GET', '/me'); await n.no(403, 'POST', '/login/2fa', { step: s, code: first }); await n.no(400, 'POST', '/login/2fa', { step: 'x', code: at(0) }); await n.no(400, 'POST', '/login/2fa', { code: at(0) });
  const code = at(1), both = await Promise.all([login(), login()].map(async p => new U().call('POST', '/login/2fa', { step: await p, code }))); // The same one sent at the same time: only one succeeds
  assert.deepEqual(both.map(r => r.s).sort(), [200, 403]);
  // Backup codes: each works once, upper or lower case, with or without the dash
  const s2 = await login(), r = new U(); await r.ok('POST', '/login/2fa', { step: s2, code: codes[0].toUpperCase().replace('-', ' ') }); await r.ok('GET', '/me'); await new U().no(400, 'POST', '/login/2fa', { step: s2, code: codes[1] });
  await new U().no(403, 'POST', '/login/2fa', { step: await login(), code: codes[0] }); assert.equal((await a.ok('GET', '/me/security')).recovery_left, 9);
  const more = (await a.ok('POST', '/me/2fa/recovery', { password: P })).codes; await new U().no(403, 'POST', '/login/2fa', { step: await login(), code: codes[1] }); await new U().ok('POST', '/login/2fa', { step: await login(), code: more[0] });
  // Someone else's backup code does not work; a password change cancels a half-finished sign-in
  const b = await reg('ben'), sb = (await b.ok('POST', '/me/2fa/setup', { password: P })).secret; const bc = (await b.ok('POST', '/me/2fa/enable', { code: codeAt(sb, stepOf(Date.now())) })).codes; await new U().no(403, 'POST', '/login/2fa', { step: await login(), code: bc[0] });
  const old = await login(); await a.ok('PUT', '/me/password', { old: P, password: P }); await new U().no(400, 'POST', '/login/2fa', { step: old, code: more[1] });
  // Too many guesses are blocked
  const g = new U(), st = await login(); let last!: Res; for (let i = 0; i < 11; i++) last = await g.call('POST', '/login/2fa', { step: st, code: 'aaaaa-aaaaa' }); assert.equal(last.s, 429); await new U().no(429, 'POST', '/login/2fa', { step: await login(), code: more[2] });
  await a.no(403, 'POST', '/me/2fa/disable', { password: 'x' }); await a.ok('POST', '/me/2fa/disable', { password: P }); await new U().ok('POST', '/login', { login: 'amy', password: P });
  assert.equal((await back.rows('SELECT * FROM recovery_codes WHERE user_id=1')).length, 0);
});

test('passkey', async () => {
  const c = await reg('cara'), d = await reg('dan'), k = new Key(), add = async (u: U, key: Key, x?: Fake) => { const o = await u.ok('POST', '/me/passkeys/options', { password: P }); return { step: o.step, name: 'My phone', response: key.create(o.options, x), o }; };
  await c.no(403, 'POST', '/me/passkeys/options', { password: 'x' }); await new U().no(401, 'POST', '/me/passkeys/options', { password: P });
  for (const x of [{ origin: 'https://evil.example' }, { rp: 'evil.example' }, { flags: 0x41 }]) await c.no(400, 'POST', '/me/passkeys', await add(c, k, x)); // A fake website, or no fingerprint or PIN check
  const one = await add(c, k); assert.equal(one.o.options.rp.id, 'localhost'); assert.equal(one.o.options.authenticatorSelection.residentKey, 'required');
  await d.no(400, 'POST', '/me/passkeys', one); await c.ok('POST', '/me/passkeys', one); await c.no(400, 'POST', '/me/passkeys', one); // Others cannot use it, and it cannot be sent again
  await d.no(409, 'POST', '/me/passkeys', await add(d, k)); assert.equal((await back.rows<{ t: string }>('SELECT transports t FROM passkeys'))[0].t, 'internal');
  assert.equal((await add(c, new Key())).o.options.excludeCredentials.length, 1);
  const opt = () => new U().ok('POST', '/login/passkey/options', {}), go = async (x?: Fake, key = k) => { const o = await opt(); return { step: o.step, response: key.get(o.options, x) }; };
  const u = new U(), good = await go(); await u.ok('POST', '/login/passkey', good); assert.equal((await u.ok('GET', '/me')).user.login, 'cara'); await new U().no(400, 'POST', '/login/passkey', good);
  for (const x of [{ origin: 'https://evil.example' }, { rp: 'evil.example' }, { flags: 0x01 }, { count: 1 }, { priv: new Key().priv }]) await new U().no(401, 'POST', '/login/passkey', await go(x));
  await new U().no(401, 'POST', '/login/passkey', await go({}, new Key())); await new U().no(401, 'POST', '/login/passkey', { step: (await opt()).step }); // Not registered, or incomplete
  const o1 = await opt(), o2 = await opt(); await new U().no(401, 'POST', '/login/passkey', { step: o1.step, response: k.get(o2.options) }); // The wrong challenge
  // With two-step verification on, a passkey still signs in directly
  const s = (await c.ok('POST', '/me/2fa/setup', { password: P })).secret; await c.ok('POST', '/me/2fa/enable', { code: codeAt(s, stepOf(Date.now())) }); assert.ok((await new U().ok('POST', '/login', { login: 'cara', password: P })).twofa); await new U().ok('POST', '/login/passkey', await go());
  const list = (await c.ok('GET', '/me/security')).passkeys; assert.equal(list.length, 1); assert.ok(list[0].last_used_at && list[0].name === 'My phone' && !list[0].public_key);
  await d.no(404, 'POST', '/me/passkeys/remove', { id: list[0].id, password: P }); await c.no(403, 'POST', '/me/passkeys/remove', { id: list[0].id, password: 'x' }); await c.ok('POST', '/me/passkeys/remove', { id: list[0].id, password: P }); await new U().no(401, 'POST', '/login/passkey', await go());
  if (kind === 'mysql') { // Reset by an admin
    const run = async (...a: string[]) => (await promisify(execFile)(process.execPath, ['--import', 'tsx', 'scripts/reset-password.ts', 'CARA', ...a])).stdout, pw = (t: string) => /temporary password: ([\w-]+)/.exec(t)![1];
    const r1 = await run(); assert.match(r1, /still needs an app code/); assert.ok((await new U().ok('POST', '/login', { login: 'cara', password: pw(r1) })).twofa);
    const r2 = await run('--clear-2fa'); const u = new U(), l = await u.ok('POST', '/login', { login: 'cara', password: pw(r2) }); assert.ok(!l.twofa && l.renew); await u.ok('POST', '/login/renew', { step: l.step, password: P }); assert.equal((await u.ok('GET', '/me')).user.login, 'cara');
  }
});
