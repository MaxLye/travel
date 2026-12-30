declare const self: ServiceWorkerGlobalScope;
// shell: the files needed to open the app; files: photos and recordings that have been viewed (cleared by the page on sign-out)
const SHELL = 'shell-v6', FILES = 'files', LIMIT = 300;
self.addEventListener('install', e => e.waitUntil(fetch('/', { cache: 'no-cache' }).then(keep).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== SHELL && x !== FILES).map(x => caches.delete(x)))).then(() => self.clients.claim())));
// Store every file of this version before switching to its home page, so nothing is missing offline
const isPage = (r: Response) => (r.headers.get('content-type') || '').includes('text/html'), good = (r: Response) => r.ok && !isPage(r); // During a deploy we may get the wrong content, which must not be stored
async function keep(r: Response) {
  if (!r.ok || !isPage(r)) throw new Error('not the app');
  // Only compare which files are used: Cloudflare adds something different to the page every time, and that does not make it a new version
  const list = (h: string) => [...new Set(h.match(/\/assets\/[\w.-]+/g))].sort(), c = await caches.open(SHELL), html = await r.clone().text(), files = list(html), old = await c.match('/'), same = old && list(await old.text()).join() === files.join();
  await Promise.all([...files, '/logo-192.png'].map(async u => { const had = await c.match(u); if (had && good(had)) return; const x = await fetch(u, { cache: 'reload' }); if (!good(x)) throw new Error(u); await c.put(u, x); }));
  await c.put('/', r);
  if (!same) for (const k of await c.keys()) { const p = new URL(k.url).pathname; if (p.startsWith('/assets/') && !files.includes(p)) await c.delete(k); }
}
async function page(e: FetchEvent) {
  const saved = () => caches.open(SHELL).then(c => c.match('/'));
  // Use the new home page only once all its files are here; if not (during a deploy, for example), keep the old one and switch next time
  const net = fetch(e.request).then(async r => { if (r.status >= 500) return (await saved()) || r; if (!r.ok || !isPage(r)) return r; try { await keep(r.clone()); return r; } catch { return (await saved()) || r; } }); e.waitUntil(net.catch(() => {}));
  // On a very slow network, wait four seconds at most and then open the stored one
  const slow = new Promise(r => setTimeout(r, 4000)).then(saved).then(r => r || net);
  try { return await Promise.race([net, slow]); } catch { return (await saved()) || Response.error(); }
}
async function asset(req: Request) {
  const c = await caches.open(SHELL), hit = await c.match(req);
  if (hit && good(hit)) return hit;
  const r = await fetch(req); if (good(r)) await c.put(req, r.clone()); return r;
}
async function file(e: FetchEvent) {
  const c = await caches.open(FILES), hit = await c.match(e.request); if (hit) return hit;
  const r = await fetch(e.request);
  if (r.status === 200) { const copy = r.clone(); e.waitUntil(c.put(e.request, copy).then(async () => { const [, face] = e.request.url.match(/(.*\/api\/avatar\/\d+\/)/) || [], k: Request[] = []; for (const x of await c.keys()) if (face && x.url !== e.request.url && x.url.startsWith(face)) await c.delete(x); else k.push(x); /* the avatar changed, so do not keep the old one */ for (const x of k.slice(0, Math.max(0, k.length - LIMIT))) await c.delete(x); }).catch(() => {})); }
  return r;
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), nav = e.request.mode === 'navigate';
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.startsWith('/api/')) { if (!nav && /^\/api\/(image\/\d+|voice\/\d+|avatar\/\d+\/[\w-]+|groups\/\d+\/expenses\/\d+\/photos\/\d+)$/.test(u.pathname)) e.respondWith(file(e)); return; }
  if (nav) e.respondWith(page(e));
  else if (u.pathname.startsWith('/assets/') || u.pathname === '/logo-192.png') e.respondWith(asset(e.request));
});
self.addEventListener('push', e => {
  const d = e.data!.json();
  e.waitUntil(self.registration.showNotification(d.title, { body: d.body, tag: d.tag, renotify: true, icon: '/logo-192.png', data: d.url } as NotificationOptions));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async l => {
    if (!l.length) return self.clients.openWindow(e.notification.data);
    l[0].postMessage({ go: e.notification.data });
    return l[0].focus();
  }));
});
