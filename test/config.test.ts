// Settings the host changes with environment variables: time zone, retention, currencies, whether passkeys can be used
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { decimals } from '../shared/calc.ts';
import { DEFAULTS, setConfig, type Config, type Keep } from '../shared/config.ts';
import { addDays, after, chatEnd, dayOf, noticeDays, photosEnd, sentBy, startOf } from '../shared/keep.ts';
import { canPasskeyAt } from '../shared/site.ts';
import { parseConfig } from '../worker/config.ts';
import { makeDb } from '../worker/util.ts';
import { start, type Call, type Res } from './backend.ts';

const with_ = <T>(c: Partial<Config>, f: () => T): T => { setConfig({ ...DEFAULTS, ...c }); try { return f(); } finally { setConfig(DEFAULTS); } };
test('environment variables: defaults when empty, and mistakes name the setting', () => {
  for (const e of [{}, { TIMEZONE: '', KEEP_PHOTOS: ' ', CURRENCIES: ',' }]) assert.deepEqual(parseConfig(e), DEFAULTS);
  assert.deepEqual(parseConfig({ TIMEZONE: 'Asia/Tokyo', KEEP_PHOTOS: '90D', KEEP_CHAT: 'off', CURRENCIES: 'BND:B$:2, PKR,KWD', DEFAULT_CURRENCY: 'BND' }), { zone: 'Asia/Tokyo', photos: { n: 90, unit: 'd' }, chat: null, currencies: { BND: { sign: 'B$', dec: 2 }, PKR: { sign: 'PKR', dec: 2 }, KWD: { sign: 'KWD', dec: 3 } }, currency: 'BND' });
  for (const [k, v] of [['TIMEZONE', 'Mars/One'], ['KEEP_PHOTOS', '0d'], ['KEEP_PHOTOS', '1 year'], ['KEEP_CHAT', 'never'], ['CURRENCIES', 'bnd'], ['CURRENCIES', 'MYR:RM:3'], ['CURRENCIES', 'BND:B$:4'], ['CURRENCIES', 'BND:B$:2:x'], ['DEFAULT_CURRENCY', 'PKR'], ['DEFAULT_CURRENCY', 'usd']] as const) assert.throws(() => parseConfig({ [k]: v }), new RegExp('^Error: ' + k), `${k}=${v}`);
});
test('time zone and retention', () => {
  const t = Date.parse('2026-12-25T15:30:00Z'); assert.equal(dayOf(t), '2026-12-25'); assert.equal(with_({ zone: 'Asia/Tokyo' }, () => dayOf(t)), '2026-12-26'); assert.equal(with_({ zone: 'America/New_York' }, () => dayOf(t)), '2026-12-25');
  for (const zone of ['America/New_York', 'Europe/London', 'Australia/Lord_Howe', 'Asia/Kolkata']) with_({ zone }, () => { for (let d = '2026-01-01', i = 0; i < 800; d = addDays(d, 1), i++) { assert.equal(dayOf(startOf(d)), d, zone + d); assert.notEqual(dayOf(startOf(d) - 1), d, zone + d); } });
  with_({ photos: { n: 6, unit: 'm' }, chat: null }, () => { assert.equal(photosEnd('2026-08-31'), '2027-03-01'); assert.equal(chatEnd('2026-08-31'), null); assert.equal(noticeDays(), 30); }); with_({ photos: { n: 7, unit: 'd' } }, () => { assert.equal(photosEnd('2026-12-28'), '2027-01-04'); assert.equal(noticeDays(), 7); }); assert.equal(with_({ photos: null }, () => photosEnd('2026-12-28')), null);
  for (const k of [{ n: 1, unit: 'y' }, { n: 5, unit: 'm' }, { n: 45, unit: 'd' }] as Keep[]) for (let d = '2027-01-01', i = 0; i < 500; d = addDays(d, 1), i++) { const s = sentBy(d, k); assert.ok(after(s, k) <= d && after(addDays(s, 1), k) > d, `${d} ${s}`); } // Everything due is deleted, and nothing a day early
});
test('added currencies use their own decimals', () => { assert.equal(decimals('KWD'), 2); assert.equal(with_({ currencies: { KWD: { sign: 'KD', dec: 3 } } }, () => decimals('KWD')), 3); assert.equal(decimals('JPY'), 0); });
test('passkeys: need a domain name and https; not an IP; localhost on your own computer is fine', () => {
  for (const [u, ok] of [['https://travel.example.com', true], ['http://travel.example.com', false], ['https://192.168.1.9', false], ['https://[::1]:8080', false], ['http://localhost:8080', true], ['http://127.0.0.1:8080', false], ['https://nas', false]] as const) assert.equal(canPasskeyAt(new URL(u)), ok, u);
});

const kind = process.env.BACKEND || 'd1'; if (process.env.DB_CONFIG_CONFIG) process.env.DB_CONFIG = process.env.DB_CONFIG_CONFIG;
const ENV = { TIMEZONE: 'Asia/Tokyo', KEEP_PHOTOS: 'off', KEEP_CHAT: '6m', CURRENCIES: 'BND:B$:2,KWD', DEFAULT_CURRENCY: 'BND', PUBLIC_URL: 'https://travel.example.com' }, back = await start(kind, kind === 'd1' ? 3965 : 3964, ENV), B = back.url, H = { origin: ENV.PUBLIC_URL }; test.after(() => back.stop());
let cookie = ''; const call = async (m: string, u: string, body?: object | null, h: Record<string, string> = H): Promise<Res> => { const r = await fetch(B + '/api' + u, { method: m, headers: { cookie, ...h }, body: body && JSON.stringify(body) }), c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]!; return { s: r.status, j: await r.json().catch(() => null) }; };
const ok = async (...a: Call): Promise<any> => { const r = await call(...a); assert.equal(r.s, 200, JSON.stringify([a, r])); return r.j; };

test('settings reach the page, and added currencies can be used for expenses', async () => {
  const want = { zone: 'Asia/Tokyo', photos: null, chat: { n: 6, unit: 'm' }, currencies: { BND: { sign: 'B$', dec: 2 }, KWD: { sign: 'KWD', dec: 3 } }, currency: 'BND' }; assert.deepEqual(await ok('GET', '/site'), { contact: '', config: want, home: ENV.PUBLIC_URL });
  await ok('POST', '/register', { login: 'cf-a', name: 'A', password: 'tabi-kaki-1' }); const me = await ok('GET', '/me'); assert.deepEqual(me.config, want); const today = with_({ zone: 'Asia/Tokyo' }, () => dayOf(Date.now()));
  const G = (await ok('POST', '/groups', { name: 'Kuwait', base: 'BND', rates: { KWD: 4.2 }, end_date: today })).id; await ok('POST', `/groups/${G}/expenses`, { title: 'Lunch', amount: '1.234', currency: 'KWD', date: today, payer_id: me.user.id, users: [me.user.id], client_key: 'c1' });
  const g = await ok('GET', `/groups/${G}`); assert.deepEqual([g.group.base, g.expenses[0].amount, g.total], ['BND', 1234, 518]); assert.equal((await call('POST', '/groups', { name: 'x', base: 'PKR', rates: {}, end_date: today })).s, 400);
  // With photos kept forever there is no expiry date
  const a = await ok('GET', `/rooms/${encodeURIComponent('g:' + G)}/photos`); assert.deepEqual([a.keep, a.soon], [null, false]); assert.equal(await makeDb(back.db).get('SELECT id FROM users WHERE admin=1'), null);
});
test('passkeys only work from the official address', async () => {
  assert.match((await ok('POST', '/login/passkey/options', {})).options.rpId, /^travel\.example\.com$/); const r = await call('POST', '/login/passkey/options', {}, { origin: 'http://192.168.1.9:8080' }); assert.ok(r.s >= 400, JSON.stringify(r));
  const s = await ok('POST', '/me/passkeys/options', { password: 'tabi-kaki-1' }); assert.equal(s.options.rp.id, 'travel.example.com');
});
test('without a domain name: no passkeys, everything else works', async () => {
  if (kind === 'mysql') process.env.DB_CONFIG = process.env.DB_CONFIG_CONFIG; const b = await start(kind, kind === 'd1' ? 3963 : 3962, {}); try {
    const r = await fetch(b.url + '/api/login/passkey/options', { method: 'POST', body: '{}' }); assert.equal(r.status, 400); assert.match((await r.json() as { error: string }).error, /domain name over https/);
    if (kind === 'mysql') assert.equal((await (await fetch(b.url + '/api/site')).json() as { home: string | null }).home, null);
    const u = await fetch(b.url + '/api/register', { method: 'POST', body: JSON.stringify({ login: 'cf-b', name: 'B', password: 'tabi-kaki-1' }) }); assert.equal(u.status, 200);
  } finally { await b.stop(); }
});
test('Node edition: does not start with a wrong setting and says which one', { skip: kind !== 'mysql' && 'only in the Node edition' }, () => {
  for (const [e, want] of [[{ TIMEZONE: 'x/y' }, /TIMEZONE=x\/y/], [{ PUBLIC_URL: 'travel.example.com' }, /PUBLIC_URL/], [{ DB_CONFIG: '', DB_PASSWORD: '' }, /DB_/]] as [Record<string, string>, RegExp][]) { const r = spawnSync(process.execPath, ['--import', 'tsx', 'server/main.ts'], { encoding: 'utf8', timeout: 15000, env: { ...process.env, PORT: '3961', DATA_DIR: back.dir, ...e } }); assert.equal(r.status, 1, r.stderr); assert.match(r.stderr, want); }
});
