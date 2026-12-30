import { Hono } from 'hono';
import { translate } from '../shared/i18n/index.ts';
import { langOf } from './common.ts';
import { useEnv } from './config.ts';
import { readSid, renameSid } from './session.ts';
import { Err, ipOf, makeDb, need, now, readBody, sha } from './util.ts';
import { account, open } from './routes/account.ts';
import { openSecurity, security } from './routes/security.ts';
import { groups } from './routes/groups.ts';
import { members, openJoin } from './routes/members.ts';
import { expenses } from './routes/expenses.ts';
import { chat } from './routes/chat.ts';
import { people } from './routes/people.ts';
import { places } from './routes/places.ts';
import { spots } from './routes/spots.ts';
import { plans } from './routes/plans.ts';
import { polls } from './routes/polls.ts';
import { close } from './routes/close.ts';
import { circles } from './routes/circles.ts';
import { reports } from './routes/reports.ts';
import { avatar } from './routes/avatar.ts';
import { admin } from './routes/admin.ts';
import type { Args, ErrCode } from '../shared/check.ts';
import type { Body, HubApi, OpenCtx, OpenEnv, User } from './types.ts';

export const app = new Hono<OpenEnv>().basePath('/api');
const OPEN = /^\/api\/(register|login|login\/2fa|login\/renew|login\/passkey|login\/passkey\/options|logout|site)$/, RAW = /^\/api\/(groups\/\d+\/expenses\/\d+\/photos|rooms\/[^/]+\/(voice|image)|me\/avatar)$/;
// 只收自己网站送来的写入与即时连线（协定、网域、port 都要一样）
const sameOrigin = (c: OpenCtx) => { const o = c.req.header('origin'); return !o || o === new URL(c.req.url).origin || (!!c.env.PUBLIC_URL && o === new URL(c.env.PUBLIC_URL).origin); };

const fail = (c: OpenCtx, code: ErrCode, msg: string, args?: Args) => c.json({ error: translate(langOf(c), msg, args) }, code);
app.onError((e, c) => {
  if (e instanceof Err) return fail(c, e.code, e.message, e.args);
  if (e instanceof URIError) return fail(c, 400, '网址不正确');
  console.error(e);
  return fail(c, 500, '系统出错了，请稍后再试');
});
app.notFound(c => fail(c, 404, '找不到'));

app.use('*', async (c, next) => {
  useEnv(c.env); await next();
  const h = c.res.headers; if (c.res.status === 101 || h.has('X-Content-Type-Options')) return; // 即时连线、或 Hub 已经设好的回应
  for (const [k, v] of [['X-Content-Type-Options', 'nosniff'], ['Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'"], ['Cross-Origin-Resource-Policy', 'same-origin'], ['Cache-Control', 'no-store']] as const) h.set(k, v);
});
app.use('*', async (c, next) => {
  const get = c.req.method === 'GET', path = c.req.path, isOpen = OPEN.test(path), local = c.env.LOCAL_HUB;
  need(get || path !== '/api/ws', 405, '找不到');
  need(get && path !== '/api/ws' || sameOrigin(c), 403, '来源不正确');
  const hub: HubApi = local || c.env.HUB.get(c.env.HUB.idFromName('main'), { locationHint: 'apac' }) as unknown as HubApi, db = makeDb(c.env.DB), ip = ipOf(c);
  if (isOpen && ip && path !== '/api/logout') need(await hub.burst('ip:' + ip, 200, 9e5), 429, '尝试太多次，请稍后再试');
  const sid = readSid(c), user = sid ? await db.get<User>('SELECT u.id,u.login,u.name,u.theme,u.lang,u.clock,u.map,u.map_look,u.avatar,u.admin,s.token_hash sid,s.expires_at exp FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?', sha(sid), now()) : null;
  c.set('db', db); c.set('hub', hub); c.set('user', user);
  need(user || isOpen || (get && /^\/api\/join\/[^/]+$/.test(path)), 401, '请先登录');
  if (!get && !isOpen && !local) return hub.fetch(c.req.raw); // 确认有登录，才交给 Hub 排队写入
  if (user && path === '/api/me') renameSid(c, user.exp);
  const who = c.req.header('x-user'); need(!who || !user || who === String(user.id), 412, '这个浏览器已换成另一个账号，请重新整理'); // 别的分页换了账号时，这一页的改动不能记到别人名下
  if (!get && !isOpen) need(await hub.burst('w:' + user!.id, 1000, 6e5), 429, '尝试太多次，请稍后再试');
  if (!get) {
    const raw = RAW.test(path);
    const data = await readBody(c.req.raw, raw ? 6e6 : 2e5); let body: unknown = data;
    if (!raw) {
      try { body = data.length ? JSON.parse(data.toString()) : {}; } catch { throw new Err(400, '资料格式不正确'); }
      need(body && typeof body === 'object', 400, '资料格式不正确');
    }
    c.set('body', body as Body);
  }
  if (local && !get && !isOpen) await local.serial(next); else await next();
});
app.get('/ws', c => {
  need(c.req.header('upgrade') === 'websocket', 426, '需要即时连线');
  const { id, sid, exp } = c.var.user!;
  return c.var.hub.fetch(new Request('https://hub/', { headers: { Upgrade: 'websocket', 'x-uid': String(id), 'x-sid': sid, 'x-exp': String(exp) } })); // 只有这里会用这个网址，外面来的请求冒充不了
});
for (const r of [open, openSecurity, openJoin]) app.route('/', r);
for (const r of [account, avatar, security, close, groups, members, people, places, spots, plans, expenses, chat, polls, circles, reports, admin]) app.route('/', r);
