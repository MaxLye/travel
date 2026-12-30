// 两步验证（2FA）与 passkey
import crypto from 'node:crypto';
import { Hono } from 'hono';
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';
import { Err, checkPass, hashPass, ipOf, limit, need, now, password, rows, sha, str, token } from '../util.ts';
import { base32, matchStep, newSecret, otpauth } from '../totp.ts';
import { startSession } from '../session.ts';
import { langOf } from '../common.ts';
import { translate } from '../../shared/i18n/index.ts';
import { canPasskeyAt } from '../../shared/site.ts';
import type { AuthenticationResponseJSON, AuthenticatorTransport, RegistrationResponseJSON } from '@simplewebauthn/server';
import type { SecurityInfo } from '../../shared/types.ts';
import type { AnyCtx, AppEnv, Ctx, Db, OpenEnv } from '../types.ts';

const STEP_MS = 5 * 6e4, MAX_KEYS = 20, ALGS = [-7, -257]; // ES256、RS256：手机、电脑、实体金钥都支援
const EXPIRED = '等太久了，请重新开始';
const site = (c: AnyCtx) => { const u = new URL(c.env.PUBLIC_URL || c.req.url); return { rpID: u.hostname, origin: u.origin }; }; // 正式网址以设定为准，不相信请求里的网域
// passkey 绑在网域上：用 IP 或没有 https 打开的都不能用（在自己电脑上试的 localhost 例外）。不是从正式网址打开的，浏览器也不会答应
function keySite(c: AnyCtx) {
  const s = site(c), from = c.req.header('origin'); need(canPasskeyAt(new URL(s.origin)), 400, '要用网域和 https 打开这个网站，才能用 passkey');
  need(!from || from === s.origin, 400, '要从 {url} 打开，才能用 passkey', { url: s.origin }); return s;
}

// ---------- 做到一半的状态 ----------
interface Step { token_hash: string; kind: string; user_id: number | null; data: string; expires_at: number }
export async function newStep(db: Db, kind: string, uid: number | null, data = '') {
  const t = token(24);
  await db.run('DELETE FROM auth_steps WHERE expires_at<?', now());
  await db.run('INSERT INTO auth_steps(token_hash,kind,user_id,data,expires_at) VALUES(?,?,?,?,?)', sha(t), kind, uid, data, now() + STEP_MS);
  return t;
}
export const readStep = async (db: Db, kind: string, t: unknown) => { const r = await db.get<Step>('SELECT * FROM auth_steps WHERE token_hash=? AND kind=? AND expires_at>?', sha(String(t || '')), kind, now()); need(r, 400, EXPIRED); return r; };
export const useStep = async (db: Db, r: Step) => need((await db.run('DELETE FROM auth_steps WHERE token_hash=?', r.token_hash)).meta.changes === 1, 400, EXPIRED);

// ---------- 验证码 ----------
export const twofaOn = (db: Db, uid: number) => db.get('SELECT 1 x FROM twofa WHERE user_id=? AND confirmed=1', uid);
interface Twofa { user_id: number; secret: string; confirmed: number; last_step: number; at: number }
async function useTotp(db: Db, row: Twofa, code: string) {
  if (!/^\d{6}$/.test(code)) return false;
  const step = matchStep(row.secret, code, now());
  return step !== null && (await db.run('UPDATE twofa SET last_step=? WHERE user_id=? AND last_step<?', step, row.user_id, step)).meta.changes === 1;
}
const recoveryHash = (uid: number, code: string) => sha(`${uid}:${code.toLowerCase().replace(/[^a-z2-7]/g, '')}`);
const useRecovery = async (db: Db, uid: number, code: string) => (await db.run('DELETE FROM recovery_codes WHERE user_id=? AND hash=?', uid, recoveryHash(uid, code))).meta.changes === 1;
function newRecovery(db: Db, uid: number) {
  const codes = Array.from({ length: 10 }, () => base32(crypto.randomBytes(7)).slice(0, 10).toLowerCase().replace(/^.{5}/, '$&-'));
  return { codes, sql: [db.q('DELETE FROM recovery_codes WHERE user_id=?', uid), ...codes.map(x => db.q('INSERT INTO recovery_codes(user_id,hash) VALUES(?,?)', uid, recoveryHash(uid, x)))] };
}
// 改安全设定前要再输入一次密码
export async function confirmPassword(c: Ctx) {
  const { db, hub, user, body } = c.var, key = 'pw:' + user.id;
  await limit(c, key, 10, 9e5);
  need(typeof body.password === 'string' && body.password.length <= 200 && await checkPass(body.password, (await db.get<{ pass: string }>('SELECT pass FROM users WHERE id=?', user.id))!.pass), 403, '密码不正确');
  await hub.clearLimit(key);
}

// 有开两步验证的，再确认一次验证码（或备用码）
async function checkCode(c: AnyCtx, uid: number) {
  const { db, hub, body } = c.var, key = 'mfa:' + uid, code = str(body.code, 40, '验证码').replace(/\s/g, '');
  await limit(c, key, 10, 9e5);
  const row = await db.get<Twofa>('SELECT * FROM twofa WHERE user_id=? AND confirmed=1', uid); need(row, 400, EXPIRED);
  need(await useTotp(db, row, code) || (code.length >= 10 && await useRecovery(db, uid, code)), 403, '验证码不正确，或已经用过');
  return () => hub.clearLimit(key);
}
export async function confirmCode(c: Ctx) { if (await twofaOn(c.var.db, c.var.user.id)) await (await checkCode(c, c.var.user.id))(); }

// ---------- 登录（不用先登录） ----------
// 密码（和验证码）都对了。用临时密码的还不算登录，要先设自己的新密码
export async function enter(c: AnyCtx, uid: number) {
  const { db } = c.var;
  if ((await db.get<{ pass_temp: number | null }>('SELECT pass_temp FROM users WHERE id=?', uid))!.pass_temp) return { renew: true, step: await newStep(db, 'renew', uid) };
  await startSession(c, uid); return { ok: true };
}
export const openSecurity = new Hono<OpenEnv>();
openSecurity.post('/login/renew', async c => {
  const { db, hub, body } = c.var, s = await readStep(db, 'renew', body.step), uid = s.user_id!; await limit(c, 'pw:' + uid, 10, 9e5);
  const u = await db.get<{ login: string; pass: string }>('SELECT login,pass FROM users WHERE id=? AND pass_temp IS NOT NULL AND deleted_at IS NULL', uid); need(u, 400, EXPIRED);
  password(body.password, u.login); need(!await checkPass(body.password, u.pass), 400, '新密码不能跟临时密码一样');
  const hash = await hashPass(body.password); await useStep(db, s);
  await db.batch([db.q('UPDATE users SET pass=?,pass_temp=NULL WHERE id=?', hash, uid), ...['auth_steps', 'sessions'].map(t => db.q(`DELETE FROM ${t} WHERE user_id=?`, uid))]);
  await hub.dropOthers(uid, null); await hub.clearLimit('pw:' + uid); await startSession(c, uid);
  return c.json({ ok: true });
});
openSecurity.post('/login/2fa', async c => {
  const { db, body } = c.var, s = await readStep(db, 'mfa', body.step), clear = await checkCode(c, s.user_id!);
  await useStep(db, s);
  await clear();
  return c.json(await enter(c, s.user_id!));
});
openSecurity.post('/login/passkey/options', async c => {
  const ip = ipOf(c); if (ip) need(await c.var.hub.burst('passkey:' + ip, 100, 9e5), 429, '尝试太多次，请稍后再试');
  const options = await generateAuthenticationOptions({ rpID: keySite(c).rpID, userVerification: 'required', timeout: STEP_MS });
  return c.json({ step: await newStep(c.var.db, 'pk-login', null, options.challenge), options });
});
openSecurity.post('/login/passkey', async c => {
  const { db, body } = c.var, s = await readStep(db, 'pk-login', body.step);
  await useStep(db, s); // 每次挑战只能试一次
  const k = await db.get<{ id: string; user_id: number; public_key: string; counter: number }>('SELECT * FROM passkeys WHERE id=?', String((body.response as AuthenticationResponseJSON | undefined)?.id || '')), { rpID, origin } = keySite(c);
  need(k, 401, '找不到这个 passkey，可能已经被移除');
  const r = await verifyAuthenticationResponse({ response: body.response as AuthenticationResponseJSON, expectedChallenge: s.data, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
    credential: { id: k.id, publicKey: new Uint8Array(Buffer.from(k.public_key, 'base64url')), counter: k.counter } }).catch(() => null);
  need(r?.verified, 401, 'passkey 验证失败，请再试一次');
  await db.run('UPDATE passkeys SET counter=?,last_used_at=? WHERE id=?', r.authenticationInfo.newCounter, now(), k.id);
  await startSession(c, k.user_id);
  return c.json({ ok: true });
});

// ---------- 设定 ----------
export const security = new Hono<AppEnv>();
security.get('/me/security', async c => {
  const { db, user } = c.var, [f, r, k] = rows(await db.batch([
    db.q<{ at: number }>('SELECT at FROM twofa WHERE user_id=? AND confirmed=1', user.id),
    db.q<{ n: number }>('SELECT count(*) n FROM recovery_codes WHERE user_id=?', user.id),
    db.q<SecurityInfo['passkeys'][number]>('SELECT id,name,created_at,last_used_at FROM passkeys WHERE user_id=? ORDER BY created_at,id', user.id)]));
  return c.json({ twofa: !!f.length, recovery_left: f.length ? r[0].n : 0, passkeys: k } satisfies SecurityInfo);
});
security.post('/me/2fa/setup', async c => {
  const { db, user } = c.var, secret = newSecret();
  await confirmPassword(c);
  need(!await twofaOn(db, user.id), 409, '两步验证已经开启');
  await db.batch([db.q('DELETE FROM twofa WHERE user_id=?', user.id), db.q('INSERT INTO twofa(user_id,secret,at) VALUES(?,?,?)', user.id, secret, now())]);
  return c.json({ secret, uri: otpauth(secret, `${user.login} (${site(c).rpID})`, translate(langOf(c), '同行账')) });
});
security.post('/me/2fa/enable', async c => {
  const { db, user, body } = c.var, row = await db.get<Twofa>('SELECT * FROM twofa WHERE user_id=? AND confirmed=0', user.id);
  need(row && row.at > now() - 6 * STEP_MS, 400, EXPIRED);
  await limit(c, 'mfa:' + user.id, 10, 9e5);
  need(await useTotp(db, row, str(body.code, 40, '验证码').replace(/\s/g, '')), 400, '验证码不正确，请看 App 上最新的 6 位数');
  const { codes, sql } = newRecovery(db, user.id);
  await db.batch([db.q('UPDATE twofa SET confirmed=1,at=? WHERE user_id=?', now(), user.id), ...sql]);
  await c.var.hub.clearLimit('mfa:' + user.id);
  return c.json({ codes });
});
security.post('/me/2fa/recovery', async c => {
  const { db, user } = c.var;
  await confirmPassword(c);
  need(await twofaOn(db, user.id), 400, '两步验证还没开启');
  const { codes, sql } = newRecovery(db, user.id);
  await db.batch(sql);
  return c.json({ codes });
});
security.post('/me/2fa/disable', async c => {
  const { db, user } = c.var;
  await confirmPassword(c);
  await db.batch(['twofa', 'recovery_codes', 'auth_steps'].map(t => db.q(`DELETE FROM ${t} WHERE user_id=?`, user.id)));
  return c.json({ ok: true });
});
security.post('/me/passkeys/options', async c => {
  const { db, user } = c.var;
  await confirmPassword(c);
  const list = await db.all<{ id: string; transports: string }>('SELECT id,transports FROM passkeys WHERE user_id=?', user.id); need(list.length < MAX_KEYS, 400, '最多 {n} 个 passkey', { n: MAX_KEYS });
  const options = await generateRegistrationOptions({
    rpName: translate(langOf(c), '同行账'), rpID: keySite(c).rpID, userName: user.login, userDisplayName: user.name, userID: new Uint8Array(crypto.createHash('sha256').update('easy-travel:' + user.id).digest()),
    attestationType: 'none', supportedAlgorithmIDs: ALGS, timeout: STEP_MS, authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    excludeCredentials: list.map(k => ({ id: k.id, transports: k.transports ? k.transports.split(',') as AuthenticatorTransport[] : undefined })) });
  return c.json({ step: await newStep(db, 'pk-add', user.id, options.challenge), options });
});
security.post('/me/passkeys', async c => {
  const { db, user, body } = c.var, name = str(body.name, 40, '名称'), s = await readStep(db, 'pk-add', body.step), { rpID, origin } = keySite(c);
  need(s.user_id === user.id, 400, EXPIRED);
  await useStep(db, s);
  const r = await verifyRegistrationResponse({ response: body.response as RegistrationResponseJSON, expectedChallenge: s.data, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true, supportedAlgorithmIDs: ALGS }).catch(() => null);
  need(r?.verified, 400, 'passkey 验证失败，请再试一次');
  const k = r.registrationInfo.credential, via = (Array.isArray(k.transports) ? k.transports : []).filter(t => /^[a-z-]{1,20}$/.test(t)).slice(0, 8).join(',');
  need(k.id.length <= 1400, 400, '不支援这个 passkey');
  await db.run('INSERT INTO passkeys(id,user_id,public_key,counter,transports,name,created_at) VALUES(?,?,?,?,?,?,?)', k.id, user.id, Buffer.from(k.publicKey).toString('base64url'), k.counter, via, name, now())
    .catch(e => { throw /UNIQUE|Duplicate entry/.test(e.message) ? new Err(409, '这个 passkey 已经登记过') : e; });
  return c.json({ ok: true });
});
security.post('/me/passkeys/remove', async c => {
  const { db, user, body } = c.var;
  await confirmPassword(c);
  need((await db.run('DELETE FROM passkeys WHERE id=? AND user_id=?', String(body.id || ''), user.id)).meta.changes === 1, 404, '找不到这个 passkey');
  return c.json({ ok: true });
});
