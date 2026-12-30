// Web Push：内容加密（RFC 8291）与发送者签章（VAPID）
import crypto from 'node:crypto';
import { FIRST, toLang, translate } from '../shared/i18n/index.ts';
import { ints } from './util.ts';
import type { Args } from '../shared/check.ts';
import type { Lang } from '../shared/i18n/index.ts';
import type { Job } from './types.ts';

export interface Sub { endpoint: string; p256dh: string; auth: string }
export interface Vapid { publicKey: string; privateKey: string; subject: string }
export type T = (key: string, args?: Args) => string;
export type Nick = (id: number, name: string) => string;
export type Payload = (t: T, nick: Nick, uid: number) => { title: string; body: string; url: string; tag: string };
const b64 = (s: string) => Buffer.from(s, 'base64url');
const hkdf = (salt: Buffer, ikm: Buffer, info: Buffer | string, len: number) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, len));

// 只允许各浏览器官方推播服务，避免服务器被用来连任意网址
export const PUSH_HOST = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/;

export function encrypt(sub: Pick<Sub, 'p256dh' | 'auth'>, text: string) {
  const ua = b64(sub.p256dh), me = crypto.createECDH('prime256v1'), pub = me.generateKeys(), salt = crypto.randomBytes(16);
  const ikm = hkdf(b64(sub.auth), me.computeSecret(ua), Buffer.concat([Buffer.from('WebPush: info\0'), ua, pub]), 32);
  const c = crypto.createCipheriv('aes-128-gcm', hkdf(salt, ikm, 'Content-Encoding: aes128gcm\0', 16), hkdf(salt, ikm, 'Content-Encoding: nonce\0', 12));
  const head = Buffer.alloc(5); head.writeUInt32BE(4096); head[4] = pub.length;
  return Buffer.concat([salt, head, pub, c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]);
}
export async function vapidAuth(endpoint: string, vapid: Vapid) {
  const pub = b64(vapid.publicKey), j = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const key = await (globalThis as unknown as { crypto: Crypto }).crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d: vapid.privateKey, x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = `${j({ typ: 'JWT', alg: 'ES256' })}.${j({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: vapid.subject })}`;
  const sig = await (globalThis as unknown as { crypto: Crypto }).crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(head));
  return `vapid t=${head}.${Buffer.from(sig).toString('base64url')}, k=${vapid.publicKey}`;
}
export async function sendPush(sub: Sub, text: string, vapid: Vapid) {
  const r = await fetch(sub.endpoint, {
    method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000), body: encrypt(sub, text),
    headers: { Authorization: await vapidAuth(sub.endpoint, vapid), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400' },
  });
  await r.body?.cancel();
  return r.status;
}
// 在背景寄出，不让使用者等；已失效的装置会自动移除。payload(t) 用收件人的语言各产生一份
// payload(t, nick, uid)：t 依收件人的语言翻译；nick(编号, 名字) 换成收件人自己取的备注名，about 要列出会用到的编号；uid 是收件人
export function push(c: Job, userIds: number[], payload: Payload, about: number[] = []) {
  const { db } = c.var, ids = [...new Set(userIds)];
  if (!ids.length || !c.env.VAPID_PRIVATE_KEY) return;
  const text = (l: Lang, uid: number, mine: Record<number, string> = {}) => JSON.stringify(payload((key, args) => translate(l, key, args), (id, name) => mine[id] || name, uid)), vapid = { publicKey: c.env.VAPID_PUBLIC_KEY!, privateKey: c.env.VAPID_PRIVATE_KEY, subject: c.env.VAPID_SUBJECT || 'mailto:push@example.com' };
  c.executionCtx.waitUntil((async () => {
    const subs = await db.all<Sub & { user_id: number; lang: Lang | null }>(`SELECT p.*,u.lang FROM push_subs p JOIN users u ON u.id=p.user_id WHERE p.user_id IN (${ints(ids)})`);
    const names: Record<number, Record<number, string>> = {}; if (subs.length && about.length) for (const a of await db.all<{ user_id: number; target_id: number; name: string }>(`SELECT user_id,target_id,name FROM aliases WHERE user_id IN (${ints(ids)}) AND target_id IN (${ints(about)})`)) (names[a.user_id] ??= {})[a.target_id] = a.name;
    await Promise.all(subs.map(async s => {
      try {
        const code = await sendPush(s, text(toLang(s.lang) ?? FIRST, s.user_id, names[s.user_id]), vapid);
        if (code === 404 || code === 410) await db.run('DELETE FROM push_subs WHERE endpoint=?', s.endpoint);
        else if (code >= 300) console.error('push failed', code);
      } catch (e) { console.error('push failed', (e as Error).message); }
    }));
  })().catch(e => console.error(e)));
}
