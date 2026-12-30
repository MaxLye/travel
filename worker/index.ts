import { app } from './app.ts';
import type { Hub } from './hub.ts';
import type { Env } from './types.ts';
export { Hub } from './hub.ts';

// 画面档案由 Cloudflare 直接送出，找不到的才会来到这里：网址路径（/g/1/chat）给首页；
// 档案（例如部署中还没到齐的程序档）一定要回 404，回成首页的话会被浏览器当成程序存起来，画面就一直空白
function web(req: Request, env: Env) {
  const u = new URL(req.url);
  if (/\.\w+$|^\/assets\//.test(u.pathname)) return new Response('404', { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  return env.ASSETS.fetch(new Request(new URL('/', u), { method: req.method === 'HEAD' ? 'HEAD' : 'GET', headers: req.headers }));
}
export default {
  fetch: (req: Request, env: Env, ctx: ExecutionContext) => new URL(req.url).pathname.startsWith('/api/') ? app.fetch(req, env, ctx) : web(req, env),
  // 备份成功了才检查图片到期
  scheduled: (ev: ScheduledController, env: Env, ctx: ExecutionContext) => { const hub = env.HUB.get(env.HUB.idFromName('main'), { locationHint: 'apac' }) as unknown as Hub; ctx.waitUntil(hub.backup().then(() => hub.expire())); },
};
