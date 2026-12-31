// Runs the example extension on top of the core: the server first, then the pages in a browser. BACKEND=mysql runs it on Node instead of Cloudflare
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type { AdminLog, Guest, Me } from '../../shared/types.ts';
import type { Call, Res } from '../backend.ts';
import type { Motto } from './shared.ts';

// The app being run is the extension's folder, not the core
const HERE = import.meta.dirname, CORE = path.join(HERE, '../..'), kind = process.env.BACKEND || 'd1', D1 = kind === 'd1'; process.env.APP_ROOT = HERE; process.chdir(HERE);
const mig = path.join(HERE, '.wrangler/migrations'); fs.rmSync(mig, { recursive: true, force: true }); for (const d of [path.join(CORE, 'migrations'), path.join(HERE, 'migrations')]) fs.cpSync(d, mig, { recursive: true });
execFileSync(process.execPath, [path.join(CORE, 'node_modules/vite/bin/vite.js'), 'build'], { cwd: HERE, stdio: 'pipe' });
const { start } = await import('../backend.ts'), { makeDb } = await import('../../worker/util.ts');
const back = await start(kind, D1 ? 3951 : 3950), B = back.url, db = makeDb(back.db); test.after(() => back.stop());
class U {
  declare id: number; declare c?: string;
  async call(m: string, u: string, body?: object | string | null, h: Record<string, string> = {}): Promise<Res> { const r = await fetch(B + '/api' + u, { method: m, headers: { cookie: this.c || '', ...h }, body: typeof body === 'string' ? body : body && JSON.stringify(body) }), sc = r.headers.get('set-cookie'); if (sc) this.c = sc.split(';')[0]; return { s: r.status, j: await r.json() }; }
  async ok(...a: Call): Promise<any> { const r = await this.call(...a); assert.equal(r.s, 200, JSON.stringify([a.slice(0, 2), r.s, r.j])); return r.j; }
  async no(code: number, ...a: Call): Promise<Res> { const r = await this.call(...a); assert.equal(r.s, code, JSON.stringify([a.slice(0, 2), r.s, r.j])); return r; }
}
const P = 'tabi-kaki-1', mk = async (login: string, name: string) => { const u = new U(); await u.ok('POST', '/register', { login, name, password: P }); u.id = (await u.ok('GET', '/me')).user.id; return u; };
const ann = await mk('ex-ann', 'Ann'), ben = await mk('ex-ben', 'Ben'), out = new U(), me = async (u: U): Promise<Me> => u.ok('GET', '/me');

test('own routes, columns and tables, and fields added to the answers of the core', async () => {
  assert.equal((await me(ann)).user.motto, null); assert.equal((await out.ok('GET', '/site') as Guest).mottos, 0);
  await ann.ok('PUT', '/me/motto', { motto: 'One more trip' }); assert.equal((await me(ann)).user.motto, 'One more trip'); assert.equal((await me(ben)).user.motto, null);
  assert.deepEqual((await ann.ok('GET', '/me/mottos') as Motto[]).map(m => m.motto), ['One more trip']); assert.equal((await out.ok('GET', '/site') as Guest).mottos, 1);
  assert.equal((await ann.no(400, 'PUT', '/me/motto', { motto: 'x'.repeat(81) }, { 'x-lang': 'zh-cn' })).j.error, '座右铭太长了');
});
test('own routes are protected like those of the core', async () => {
  for (const [m, u] of [['PUT', '/me/motto'], ['GET', '/me/mottos'], ['POST', '/slow/1']] as const) await out.no(401, m, u, m === 'GET' ? undefined : {});
  await ann.no(403, 'PUT', '/me/motto', { motto: 'x' }, { origin: 'https://evil.example' }); await out.no(403, 'POST', '/hook', {}, { origin: 'https://evil.example' });
  await out.no(401, 'GET', '/hook'); await out.no(401, 'PUT', '/hook', {}); await out.no(401, 'POST', '/hook/more', {}); // Only this method and exactly this path are open
  await ann.no(412, 'PUT', '/me/motto', { motto: 'x' }, { 'x-user': String(ben.id) });
});
test('a route can come before one of the core and hand over to it', async () => { assert.equal((await ann.no(400, 'PUT', '/me/clock', { clock: 12 })).j.error, 'This site always uses 24 hours'); await ann.ok('PUT', '/me/clock', { clock: 24 }); assert.deepEqual(await back.rows('SELECT clock FROM users WHERE id=' + ann.id), [{ clock: 24 }]); await ann.no(400, 'PUT', '/me/clock', { clock: 7 }); });
test('a raw body arrives unchanged, and a slow direct route holds up nobody', async () => {
  const r = await out.call('POST', '/hook', '{not json'); assert.deepEqual([r.s, r.j], [200, { bytes: 9, first: 123 }]);
  let done = false; const slow = ann.ok('POST', '/slow/1500', {}).then(r => { done = true; return r; }); await new Promise(ok => setTimeout(ok, 200));
  await ben.ok('PUT', '/me/theme', { theme: null }); assert.equal(done, false); assert.equal((await slow).id, ann.id);
});
test('deleting an account empties the added columns', async () => {
  const u = await mk('ex-cat', 'Cat'); await u.ok('PUT', '/me/motto', { motto: 'Bye' }); const { step } = await u.ok('POST', '/me/delete/check', { password: P, owners: {} }); await u.ok('POST', '/me/delete', { step, login: 'ex-cat', owners: {} });
  assert.deepEqual(await back.rows(`SELECT motto FROM users WHERE id=${u.id}`), [{ motto: null }]);
});
if (D1) test('Cloudflare: page requests, and own tables in the backup', async () => {
  assert.equal(await (await fetch(B + '/hello.txt')).text(), 'hello'); assert.equal((await fetch(B + '/other.txt')).status, 404);
  for (const p of ['/', '/motto']) { const r = await fetch(B + p); assert.equal(r.headers.get('x-extension'), 'yes'); assert.match(await r.text(), /Easy Travel with an extension/); assert.match(r.headers.get('content-security-policy') || '', /default-src 'self'/); }
  const { allTables } = await import('../../worker/backup.ts'); await import('./register.ts'); assert.equal(allTables().at(-1), 'mottos');
  await fetch(B + '/cdn-cgi/handler/scheduled?cron=0+20+*+*+*'); let key: string | undefined; for (let i = 0; i < 40 && !key; i++) { await new Promise(ok => setTimeout(ok, 250)); key = (await back.env!.FILES.list({ prefix: 'backup/' })).objects[0]?.key; }
  const o = await back.env!.FILES.get(key!), data = JSON.parse(await new Response((o!.body as ReadableStream).pipeThrough(new DecompressionStream('gzip') as ReadableWritablePair)).text()) as { tables: { mottos: Motto[]; users: { motto: string | null }[] } };
  assert.deepEqual(data.tables.mottos.map(m => m.motto), ['One more trip', 'Bye']); assert.equal(data.tables.users[0]!.motto, 'One more trip');
});
test('mistakes are reported right away', async () => {
  const { Hono } = await import('hono'), { extend } = await import('../../worker/extend.ts'), bad = (h: InstanceType<typeof Hono>) => () => extend({ open: h as never });
  assert.throws(bad(new Hono().get('/x/*', c => c.text(''))), /full path/); assert.throws(bad(new Hono().all('/x', c => c.text(''))), /own method/); assert.throws(bad(new Hono().use(async (_, next) => next())), /own method/); assert.throws(() => extend({ userColumns: { 'a; DROP': 'INT' } }), /lowercase/);
  await import('../../worker/app.ts'); assert.throws(() => extend({}), /too late/);
});

test('pages: own page, replaced page, extras, texts and the change log', async t => {
  const { launch, watch } = await import('../e2e/watch.ts'), errs: string[] = [], br = await launch(), W = B.replace('127.0.0.1', 'localhost'); t.after(() => br.close());
  await db.run('UPDATE users SET admin=1 WHERE id=?', ann.id); const day = (d: string, n: number) => ({ title: 'Lunch ' + n, amount: '10', currency: 'MYR', date: d, payer_id: ann.id, users: [ann.id], client_key: 'k' + n });
  const g = (await ann.ok('POST', '/groups', { name: 'Trip', base: 'MYR', rates: {}, end_date: '2026-12-31' })).id as number; for (const [i, d] of ['2026-12-24', '2026-12-25', '2026-12-25'].entries()) await ann.ok('POST', `/groups/${g}/expenses`, day(d, i));
  const c = await br.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block', locale: 'en-GB' }), p = await c.newPage(); p.setDefaultTimeout(8000); watch(p, errs); const i = ann.c!.indexOf('='); await c.addCookies([{ name: ann.c!.slice(0, i), value: ann.c!.slice(i + 1), url: W }]);
  const at = async (s: string) => { await p.waitForSelector(`[data-spot=${s}]`, { state: 'attached' }); return (await p.locator(`[data-spot=${s}]`).evaluateAll(l => l.map(e => e.getAttribute('data-props')!))).map(x => JSON.parse(x) as object); };
  await p.goto(W + '/'); for (const s of ['shell', 'side', 'home', 'links']) assert.deepEqual(await at(s), [{}], s);
  await p.click('.top .help'); assert.deepEqual(await at('guide'), [{}]); assert.equal(await p.locator('.guide img').getAttribute('src'), '/logo-192.png'); assert.equal(await p.locator('[name=chapter]').innerText(), 'Our house rules'); await p.click('dialog .head > .icon');
  await p.goto(`${W}/g/${g}/expenses`); assert.deepEqual(await at('day'), [{ i: 0, sizes: [2, 1] }, { i: 1, sizes: [2, 1] }]); await p.click('.top [aria-label="Trip settings"]'); assert.deepEqual(await at('settings'), [{}]);
  await p.goto(`${W}/g/${g}/settle`); assert.deepEqual(await at('settle'), [{ n: 1, empty: false }, { n: 2, empty: false }]);
  await p.route(/openstreetmap|google/, r => r.abort()); await p.goto(`${W}/g/${g}/map`); assert.deepEqual(await at('map'), [{ aiming: false, n: 0 }]); assert.deepEqual(await at('places'), [{ aiming: false, n: 0 }]);
  await p.goto(W + '/s/1/album'); await p.waitForSelector('.replaced');
  await p.goto(W + '/me'); assert.equal(await p.locator('.motto p').innerText(), 'One more trip'); assert.equal(await p.locator('.motto').evaluate(e => getComputedStyle(e).borderLeftWidth), '4px'); await p.waitForSelector('text="Save the new password"');
  await p.click('.motto'); await p.waitForURL('**/motto'); await p.fill('[name=motto]', 'Slow down'); await p.click('main form .btn'); await p.waitForSelector('#toast >> text="Saved"'); await p.goto(W + '/me'); await p.waitForSelector('.motto >> text="Slow down"');
  await p.goto(W + '/admin?tab=log'); await p.waitForSelector('text="changed their motto"').catch(() => {}); const li = await p.locator('.tl li').first().innerText(); for (const x of ['Ann changed their motto', 'My motto: One more trip → Slow down', '9/80']) assert.ok(li.includes(x), li);
  await ann.ok('PUT', '/me/lang', { lang: 'zh-tw' }); await p.evaluate("localStorage.setItem('lang','zh-tw')"); await p.goto(W + '/me'); await p.waitForSelector('.motto >> text="我的座右銘"');
  assert.deepEqual(((await ann.ok('GET', '/admin/log')) as AdminLog).items.map(n => n.data.act), ['motto', 'motto', 'motto']); assert.deepEqual(errs, []);
});
