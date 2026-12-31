// Two-step verification (2FA) and passkeys
import crypto from 'node:crypto';
import { Hono } from 'hono';
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';
import { Err, ascii, checkPass, hashPass, ipOf, limit, need, now, password, rows, sha, str, token } from '../util.ts';
import { base32, matchStep, newSecret, otpauth } from '../totp.ts';
import { startSession } from '../session.ts';
import { langOf } from '../common.ts';
import { translate } from '../../shared/i18n/index.ts';
import { canPasskeyAt } from '../../shared/site.ts';
import type { AuthenticationResponseJSON, AuthenticatorTransport, RegistrationResponseJSON } from '@simplewebauthn/server';
import type { SecurityInfo } from '../../shared/types.ts';
import type { AnyCtx, AppEnv, Ctx, Db, OpenEnv } from '../types.ts';

const STEP_MS = 5 * 6e4, MAX_KEYS = 20, ALGS = [-7, -257]; // ES256 and RS256: supported by phones, computers and hardware keys
const EXPIRED = 'That took too long. Please start again.';
const site = (c: AnyCtx) => { const u = new URL(c.env.PUBLIC_URL || c.req.url); return { rpID: u.hostname, origin: u.origin }; }; // The official address comes from the settings; never believe the domain in the request
// Passkeys belong to a domain name: they do not work at an IP address or without https (except localhost on your own computer). The browser also refuses at any address other than the official one
function keySite(c: AnyCtx) {
  const s = site(c), from = c.req.header('origin'); need(canPasskeyAt(new URL(s.origin)), 400, 'Passkeys only work when this site is opened at a domain name over https.');
  need(!from || from === s.origin, 400, 'Open {url} to use passkeys.', { url: s.origin }); return s;
}

// ---------- Unfinished steps ----------
interface Step { token_hash: string; kind: string; user_id: number | null; data: string; expires_at: number }
export async function newStep(db: Db, kind: string, uid: number | null, data = '') {
  const t = token(24);
  await db.run('DELETE FROM auth_steps WHERE expires_at<?', now());
  await db.run('INSERT INTO auth_steps(token_hash,kind,user_id,data,expires_at) VALUES(?,?,?,?,?)', sha(t), kind, uid, data, now() + STEP_MS);
  return t;
}
export const readStep = async (db: Db, kind: string, t: unknown) => { const r = await db.get<Step>('SELECT * FROM auth_steps WHERE token_hash=? AND kind=? AND expires_at>?', sha(String(t || '')), kind, now()); need(r, 400, EXPIRED); return r; };
export const useStep = async (db: Db, r: Step) => need((await db.run('DELETE FROM auth_steps WHERE token_hash=?', r.token_hash)).meta.changes === 1, 400, EXPIRED);

// ---------- Codes ----------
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
// Changing security settings needs the password again
export async function confirmPassword(c: Ctx) {
  const { db, hub, user, body } = c.var, key = 'pw:' + user.id;
  await limit(c, key, 10, 9e5);
  need(typeof body.password === 'string' && body.password.length <= 200 && await checkPass(body.password, (await db.get<{ pass: string }>('SELECT pass FROM users WHERE id=?', user.id))!.pass), 403, 'Wrong password.');
  await hub.clearLimit(key);
}

// With two-step verification on, confirm a code (or a backup code) as well
async function checkCode(c: AnyCtx, uid: number) {
  const { db, hub, body } = c.var, keys = ['mfa:' + uid, 'mfa-day:' + uid], code = str(body.code, 40, 'Code').replace(/\s/g, '');
  await limit(c, keys[0]!, 10, 9e5); await limit(c, keys[1]!, 60, 864e5); // The second one is for someone who knows the password and guesses patiently
  const row = await db.get<Twofa>('SELECT * FROM twofa WHERE user_id=? AND confirmed=1', uid); need(row, 400, EXPIRED);
  need(await useTotp(db, row, code) || (code.length >= 10 && await useRecovery(db, uid, code)), 403, 'That code is wrong or has already been used.');
  return async () => { for (const k of keys) await hub.clearLimit(k); };
}
export async function confirmCode(c: Ctx) { if (await twofaOn(c.var.db, c.var.user.id)) await (await checkCode(c, c.var.user.id))(); }

// ---------- Signing in (no session needed) ----------
// The password (and code) are right. With a temporary password they are not signed in yet and must set their own first
export async function enter(c: AnyCtx, uid: number) {
  const { db } = c.var;
  if ((await db.get<{ pass_temp: number | null }>('SELECT pass_temp FROM users WHERE id=?', uid))!.pass_temp) return { renew: true, step: await newStep(db, 'renew', uid) };
  await startSession(c, uid); return { ok: true };
}
export const openSecurity = new Hono<OpenEnv>();
openSecurity.post('/login/renew', async c => {
  const { db, hub, body } = c.var, s = await readStep(db, 'renew', body.step), uid = s.user_id!; await limit(c, 'pw:' + uid, 10, 9e5);
  const u = await db.get<{ login: string; pass: string }>('SELECT login,pass FROM users WHERE id=? AND pass_temp IS NOT NULL AND deleted_at IS NULL', uid); need(u, 400, EXPIRED);
  password(body.password, u.login); need(!await checkPass(body.password, u.pass), 400, 'Your new password can’t be the same as the temporary one.');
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
  const ip = ipOf(c); if (ip) need(await c.var.hub.burst('passkey:' + ip, 100, 9e5), 429, 'Too many attempts. Please try again later.');
  const options = await generateAuthenticationOptions({ rpID: keySite(c).rpID, userVerification: 'required', timeout: STEP_MS });
  return c.json({ step: await newStep(c.var.db, 'pk-login', null, options.challenge), options });
});
openSecurity.post('/login/passkey', async c => {
  const { db, body } = c.var, s = await readStep(db, 'pk-login', body.step);
  await useStep(db, s); // Each challenge can only be tried once
  const k = await db.get<{ id: string; user_id: number; public_key: string; counter: number }>('SELECT * FROM passkeys WHERE id=?', ascii((body.response as AuthenticationResponseJSON | undefined)?.id)), { rpID, origin } = keySite(c);
  need(k, 401, 'Passkey not found. It may have been removed.');
  const r = await verifyAuthenticationResponse({ response: body.response as AuthenticationResponseJSON, expectedChallenge: s.data, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
    credential: { id: k.id, publicKey: new Uint8Array(Buffer.from(k.public_key, 'base64url')), counter: k.counter } }).catch(() => null);
  need(r?.verified, 401, 'The passkey check failed. Please try again.');
  await db.run('UPDATE passkeys SET counter=?,last_used_at=? WHERE id=?', r.authenticationInfo.newCounter, now(), k.id);
  await startSession(c, k.user_id);
  return c.json({ ok: true });
});

// ---------- Settings ----------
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
  need(!await twofaOn(db, user.id), 409, 'Two-step verification is already on.');
  await db.batch([db.q('DELETE FROM twofa WHERE user_id=?', user.id), db.q('INSERT INTO twofa(user_id,secret,at) VALUES(?,?,?)', user.id, secret, now())]);
  return c.json({ secret, uri: otpauth(secret, `${user.login} (${site(c).rpID})`, translate(langOf(c), 'Easy Travel')) });
});
security.post('/me/2fa/enable', async c => {
  const { db, user, body } = c.var, row = await db.get<Twofa>('SELECT * FROM twofa WHERE user_id=? AND confirmed=0', user.id);
  need(row && row.at > now() - 6 * STEP_MS, 400, EXPIRED);
  await limit(c, 'mfa:' + user.id, 10, 9e5);
  need(await useTotp(db, row, str(body.code, 40, 'Code').replace(/\s/g, '')), 400, 'That code is wrong. Please use the latest 6 digits in the app.');
  const { codes, sql } = newRecovery(db, user.id);
  await db.batch([db.q('UPDATE twofa SET confirmed=1,at=? WHERE user_id=?', now(), user.id), ...sql]);
  await c.var.hub.clearLimit('mfa:' + user.id);
  return c.json({ codes });
});
security.post('/me/2fa/recovery', async c => {
  const { db, user } = c.var;
  await confirmPassword(c);
  need(await twofaOn(db, user.id), 400, 'Two-step verification isn’t on yet.');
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
  const list = await db.all<{ id: string; transports: string }>('SELECT id,transports FROM passkeys WHERE user_id=?', user.id); need(list.length < MAX_KEYS, 400, 'You can have at most {n} passkeys.', { n: MAX_KEYS });
  const options = await generateRegistrationOptions({
    rpName: translate(langOf(c), 'Easy Travel'), rpID: keySite(c).rpID, userName: user.login, userDisplayName: user.name, userID: new Uint8Array(crypto.createHash('sha256').update('easy-travel:' + user.id).digest()),
    attestationType: 'none', supportedAlgorithmIDs: ALGS, timeout: STEP_MS, authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    excludeCredentials: list.map(k => ({ id: k.id, transports: k.transports ? k.transports.split(',') as AuthenticatorTransport[] : undefined })) });
  return c.json({ step: await newStep(db, 'pk-add', user.id, options.challenge), options });
});
security.post('/me/passkeys', async c => {
  const { db, user, body } = c.var, name = str(body.name, 40, 'Name#thing'), s = await readStep(db, 'pk-add', body.step), { rpID, origin } = keySite(c);
  need(s.user_id === user.id, 400, EXPIRED);
  await useStep(db, s);
  const r = await verifyRegistrationResponse({ response: body.response as RegistrationResponseJSON, expectedChallenge: s.data, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true, supportedAlgorithmIDs: ALGS }).catch(() => null);
  need(r?.verified, 400, 'The passkey check failed. Please try again.');
  const k = r.registrationInfo.credential, via = (Array.isArray(k.transports) ? k.transports : []).filter(t => /^[a-z-]{1,20}$/.test(t)).slice(0, 8).join(',');
  need(k.id.length <= 1400, 400, 'This passkey isn’t supported.');
  await db.run('INSERT INTO passkeys(id,user_id,public_key,counter,transports,name,created_at) VALUES(?,?,?,?,?,?,?)', k.id, user.id, Buffer.from(k.publicKey).toString('base64url'), k.counter, via, name, now())
    .catch(e => { throw /UNIQUE|Duplicate entry/.test(e.message) ? new Err(409, 'This passkey is already registered.') : e; });
  return c.json({ ok: true });
});
security.post('/me/passkeys/remove', async c => {
  const { db, user, body } = c.var;
  await confirmPassword(c);
  need((await db.run('DELETE FROM passkeys WHERE id=? AND user_id=?', ascii(body.id), user.id)).meta.changes === 1, 404, 'Passkey not found.');
  return c.json({ ok: true });
});
