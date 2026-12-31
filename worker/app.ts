import { Hono } from 'hono';
import { translate } from '../shared/i18n/index.ts';
import { langOf } from './common.ts';
import { useEnv } from './config.ts';
import { ext, matcher, seal, userColumns } from './extend.ts';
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
seal(); const extOpen = matcher(e => e.open), extDirect = matcher(e => e.direct), extRaw = new Set(ext.flatMap(e => e.raw ?? []).map(p => '/api' + p));
const USER = `SELECT u.id,u.login,u.name,u.theme,u.lang,u.clock,u.map,u.map_look,u.avatar,u.admin,${Object.keys(userColumns()).map(k => `u.${k},`).join('')}s.token_hash sid,s.expires_at exp FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?`;
// Only accept writes and live connections coming from our own website (protocol, domain and port must all match)
const sameOrigin = (c: OpenCtx) => { const o = c.req.header('origin'); return !o || o === new URL(c.req.url).origin || (!!c.env.PUBLIC_URL && o === new URL(c.env.PUBLIC_URL).origin); };

// One address hammering us is turned away before anything else is looked at. Cloudflare counts close to the visitor (FLOOD in wrangler.jsonc), so a flood never reaches the database or the Hub; writes come past here a second time inside the Hub and are not counted again. If Cloudflare can't count, let people in rather than stop everyone
const FLOOD = 1500, calm = async (c: OpenCtx, ip: string) => { const { FLOOD: near, LOCAL_HUB: hub } = c.env; return near ? !!hub || await near.limit({ key: ip }).then(r => r.success, () => true) : !hub || hub.burst('all:' + ip, FLOOD, 6e4); };
// Names every object already has. Nobody needs to send them, and they would change how the data behaves, so refuse the whole request
const ODD = new Set(['__proto__', 'constructor', 'toString', 'valueOf', 'toJSON']), plain = (k: string, v: unknown) => { if (ODD.has(k)) throw new SyntaxError(k); return v; }, BUSY = 'Too many attempts. Please try again later.';

const fail = (c: OpenCtx, code: ErrCode, msg: string, args?: Args) => c.json({ error: translate(langOf(c), msg, args) }, code);
app.onError((e, c) => {
  if (e instanceof Err) return fail(c, e.code, e.message, e.args);
  if (e instanceof URIError) return fail(c, 400, 'That address isn’t valid.');
  console.error(e);
  return fail(c, 500, 'Something went wrong. Please try again later.');
});
app.notFound(c => fail(c, 404, 'Not found.'));

app.use('*', async (c, next) => {
  useEnv(c.env); await next();
  const h = c.res.headers; if (c.res.status === 101 || h.has('X-Content-Type-Options')) return; // Live connections, or responses the Hub has already set up
  for (const [k, v] of [['X-Content-Type-Options', 'nosniff'], ['Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'"], ['Cross-Origin-Resource-Policy', 'same-origin'], ['Cache-Control', 'no-store']] as const) h.set(k, v);
});
app.use('*', async (c, next) => {
  const { method, path } = c.req, get = method === 'GET', isOpen = OPEN.test(path) || extOpen(method, path), direct = isOpen || extDirect(method, path), local = c.env.LOCAL_HUB;
  need(get || path !== '/api/ws', 405, 'Not found.');
  need(get && path !== '/api/ws' || sameOrigin(c), 403, 'This request came from the wrong place.');
  const hub: HubApi = local || c.env.HUB.get(c.env.HUB.idFromName('main'), { locationHint: 'apac' }) as unknown as HubApi, db = makeDb(c.env.DB), ip = ipOf(c);
  need(!ip || await calm(c, ip), 429, BUSY);
  if (isOpen && ip && path !== '/api/logout') need(await hub.burst('ip:' + ip, 200, 9e5), 429, BUSY);
  const sid = readSid(c), user = sid ? await db.get<User>(USER, sha(sid), now()) : null;
  c.set('db', db); c.set('hub', hub); c.set('user', user);
  if (!user && !isOpen && ip) need(await hub.burst('out:' + ip, 300, 9e5), 429, BUSY); // Invitations, and trying made-up sign-ins
  need(user || isOpen || (get && /^\/api\/join\/[^/]+$/.test(path)), 401, 'Please sign in first.');
  if (!get && !direct && !local) return hub.fetch(c.req.raw); // Check that they are signed in before the Hub queues the write
  if (user && path === '/api/me') renameSid(c, user.exp);
  const who = c.req.header('x-user'); need(!who || !user || who === String(user.id), 412, 'This browser is now signed in to another account. Please reload.'); // When another tab switched accounts, changes from this page must not be recorded under the other person
  if (!get && !isOpen) need(await hub.burst('w:' + user!.id, 1000, 6e5), 429, BUSY);
  if (!get) {
    const raw = RAW.test(path) || extRaw.has(path);
    const data = await readBody(c.req.raw, raw ? 6e6 : 2e5); let body: unknown = data;
    if (!raw) {
      try { body = data.length ? JSON.parse(data.toString(), plain) : {}; } catch { throw new Err(400, 'The data isn’t in the right format.'); }
      need(body && typeof body === 'object', 400, 'The data isn’t in the right format.');
    }
    c.set('body', body as Body);
  }
  if (local && !get && !direct) await local.serial(next); else await next();
});
app.get('/ws', c => {
  need(c.req.header('upgrade') === 'websocket', 426, 'A live connection is needed.');
  const { id, sid, exp } = c.var.user!;
  return c.var.hub.fetch(new Request('https://hub/', { headers: { Upgrade: 'websocket', 'x-uid': String(id), 'x-sid': sid, 'x-exp': String(exp) } })); // Only we use this address; requests from outside cannot pretend to be it
});
for (const e of ext) for (const r of [e.open, e.routes, e.direct]) if (r) app.route('/', r as Hono<OpenEnv>); // First, so they can replace one of ours
for (const r of [open, openSecurity, openJoin]) app.route('/', r);
for (const r of [account, avatar, security, close, groups, members, people, places, spots, plans, expenses, chat, polls, circles, reports, admin]) app.route('/', r);
