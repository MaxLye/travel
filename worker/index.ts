import { app } from './app.ts';
import { ext } from './extend.ts';
import type { Hub } from './hub.ts';
import type { Env } from './types.ts';
export { Hub } from './hub.ts';

// Cloudflare serves the page files itself and only sends us what it cannot find: page paths (/g/1/chat) get the home page;
// files (a script not there yet during a deploy, for example) must get a 404. Sending the home page would make browsers store it as the script and leave the page blank
async function web(req: Request, env: Env) {
  const u = new URL(req.url), home = (headers: HeadersInit = req.headers) => env.ASSETS.fetch(new Request(new URL('/', u), { method: req.method === 'HEAD' ? 'HEAD' : 'GET', headers }));
  for (const e of ext) { const r = await e.web?.(req, env, home); if (r) return r; }
  if (/\.\w+$|^\/assets\//.test(u.pathname)) return new Response('404', { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  return home();
}
export default {
  fetch: (req: Request, env: Env, ctx: ExecutionContext) => new URL(req.url).pathname.startsWith('/api/') ? app.fetch(req, env, ctx) : web(req, env),
  // Check for expired photos only after the backup worked
  scheduled: (ev: ScheduledController, env: Env, ctx: ExecutionContext) => { const hub = env.HUB.get(env.HUB.idFromName('main'), { locationHint: 'apac' }) as unknown as Hub; ctx.waitUntil(hub.backup().then(() => hub.expire())); },
};
