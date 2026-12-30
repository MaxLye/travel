import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { now, sha, token } from './util.ts';
import type { AnyCtx } from './types.ts';
const SESSION_MS = 90 * 864e5;
// Cookies starting with __Host- can only be set by this exact address, so other sites on the same domain cannot plant a fake one
const secure = (c: AnyCtx) => (c.env.PUBLIC_URL || c.req.url).startsWith('https:'), name = (c: AnyCtx) => secure(c) ? '__Host-sid' : 'sid', opt = (c: AnyCtx) => ({ path: '/', httpOnly: true, sameSite: 'Lax', secure: secure(c) }) as const;
const OLD_UNTIL = Date.parse('2027-04-01'); // People who signed in before the rename keep their old cookie until it expires
const put = (c: AnyCtx, t: string, ms: number) => { setCookie(c, name(c), t, { ...opt(c), maxAge: Math.floor(ms / 1000) }); if (secure(c) && getCookie(c, 'sid')) deleteCookie(c, 'sid', opt(c)); };
export const readSid = (c: AnyCtx) => getCookie(c, name(c)) || (now() < OLD_UNTIL && getCookie(c, 'sid')) || null;
export const renameSid = (c: AnyCtx, exp: number) => { if (secure(c) && !getCookie(c, '__Host-sid')) put(c, getCookie(c, 'sid')!, exp - now()); };
export const clearSid = (c: AnyCtx) => { deleteCookie(c, name(c), opt(c)); if (secure(c) && getCookie(c, 'sid')) deleteCookie(c, 'sid', opt(c)); };
export async function startSession(c: AnyCtx, uid: number) {
  const t = token(32);
  await c.var.db.run('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)', sha(t), uid, now() + SESSION_MS);
  put(c, t, SESSION_MS);
}
