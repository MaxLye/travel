// src/sw.ts: the offline shell. If files are missing halfway through an update, keep the old version instead of a blank page
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { transformWithOxc } from 'vite';

const O = 'https://a.example', html = (js: string, extra = '') => `<html>${extra}<script src="/assets/${js}"></script></html>`, page = (t: string) => new Response(t, { headers: { 'content-type': 'text/html' } }), js = (t: string) => new Response(t, { headers: { 'content-type': 'text/javascript' } });
type Req = string | { url: string };
interface World {
  online: boolean; site: Record<string, () => Response>; on: Record<string, (e: any) => void>; files(): string[];
  fire(t: string): Promise<unknown>; go(path: string, mode?: string): Promise<string>;
  caches: { open(n: string): Promise<{ put(k: Req, r: Response): Promise<void> }>; keys(): Promise<string[]> };
}
function world() {
  const stores = new Map<string, Map<string, Response>>(), on: World['on'] = {}, w = { online: true, site: {}, on } as World;
  const key = (k: Req) => new URL(typeof k === 'string' ? k : k.url, O).href, cache = (m: Map<string, Response>) => ({ match: async (k: Req) => m.get(key(k))?.clone(), put: async (k: Req, r: Response) => { m.set(key(k), r); }, delete: async (k: Req) => m.delete(key(k)), keys: async () => [...m.keys()].map(url => ({ url })) });
  const caches = { open: async (n: string) => { if (!stores.has(n)) stores.set(n, new Map()); return cache(stores.get(n)!); }, keys: async () => [...stores.keys()], delete: async (n: string) => stores.delete(n) };
  const fetch = async (r: Req) => { if (!w.online) throw new TypeError('offline'); const p = new URL(key(r)).pathname, f = w.site[p] ?? (p.includes('.') ? null : w.site['/']); return f ? f() : new Response('404', { status: 404 }); };
  vm.runInNewContext(code, { self: { addEventListener: (t: string, f: (e: any) => void) => { on[t] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} } }, caches, fetch, Response, URL, Set, Promise, Error, setTimeout, location: new URL(O) });
  w.fire = async (t: string) => { let p: unknown; on[t]({ waitUntil: (x: unknown) => { p = x; } }); return p; };
  w.go = async (path: string, mode = 'navigate') => { let out!: Promise<Response> | undefined; const waits: unknown[] = []; on.fetch({ request: { url: O + path, method: 'GET', mode }, respondWith: (x: Promise<Response>) => { out = x; }, waitUntil: (x: unknown) => waits.push(x) }); const r = await out; await Promise.all(waits); return (r && r.text())!; };
  w.caches = caches; w.files = () => [...(stores.get('shell-v6') || new Map()).keys()].map(k => k.replace(O, '')).sort(); return w;
}
const code = (await transformWithOxc(fs.readFileSync('src/sw.ts', 'utf8'), 'sw.ts')).code;
test('offline shell: updating, a half-finished deploy, no network', async () => {
  const w = world(); w.site = { '/': () => page(html('a1.js')), '/assets/a1.js': () => js('one'), '/logo-192.png': () => js('x'), '/assets/enc.wasm': () => js('wasm') };
  await w.fire('install'); await w.fire('activate'); assert.deepEqual(w.files(), ['/', '/assets/a1.js', '/logo-192.png']);
  await w.go('/assets/enc.wasm', 'cors'); w.online = false; assert.equal(await w.go('/g/1/chat'), html('a1.js')); assert.equal(await w.go('/assets/a1.js', 'no-cors'), 'one'); assert.equal(await w.go('/assets/enc.wasm', 'cors'), 'wasm');
  // Cloudflare adds something different to the page every time; that is not a new version and stored files stay
  w.online = true; w.site['/'] = () => page(html('a1.js', '<!-- ' + Math.random() + ' -->')); await w.go('/'); assert.ok(w.files().includes('/assets/enc.wasm'));
  // Halfway through a deploy: the new home page is there but scripts return 404 or the home page → keep the old version and never store the wrong thing
  w.site['/'] = () => page(html('b2.js')); assert.match(await w.go('/'), /a1\.js/); w.site['/assets/b2.js'] = () => page(html('b2.js')); assert.match(await w.go('/me'), /a1\.js/); assert.ok(!w.files().includes('/assets/b2.js')); assert.match(await w.go('/assets/b2.js', 'no-cors'), /html/); assert.ok(!w.files().includes('/assets/b2.js'));
  // Switch only when everything is there, and clear the old files
  w.site['/assets/b2.js'] = () => js('two'); assert.match(await w.go('/'), /b2\.js/); assert.deepEqual(w.files(), ['/', '/assets/b2.js', '/logo-192.png']); w.online = false; assert.match(await w.go('/me'), /b2\.js/);
  // An earlier version stored the wrong content: it is thrown away on update, and wrong files in the same cache are fetched again
  w.online = true; await (await w.caches.open('shell-v5')).put('/assets/b2.js', page('broken')); await (await w.caches.open('shell-v6')).put('/assets/b2.js', page('broken')); assert.equal(await w.go('/assets/b2.js', 'no-cors'), 'two');
  await (await w.caches.open('shell-v6')).put('/assets/b2.js', page('broken')); await w.fire('install'); await w.fire('activate'); assert.deepEqual(await w.caches.keys(), ['shell-v6']); w.online = false; assert.equal(await w.go('/assets/b2.js', 'no-cors'), 'two');
  // A wrong response, such as a hotel Wi-Fi sign-in page, does not replace the stored home page
  w.online = true; w.site['/'] = () => new Response('bad', { status: 502, headers: { 'content-type': 'text/html' } }); assert.match(await w.go('/'), /b2\.js/); w.online = false; assert.match(await w.go('/'), /b2\.js/);
});
