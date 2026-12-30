import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import * as ece from 'http_ece';
import type { Lang } from '../shared/i18n/index.ts';
import type { Job } from '../worker/types.ts';
import { encrypt, push, vapidAuth, PUSH_HOST, type Payload } from '../worker/push.ts';
import { vapidKeys } from './backend.ts';

test('push: browsers can decrypt it and the signature is right', async () => {
  const ua = crypto.createECDH('prime256v1'), p256dh = ua.generateKeys('base64url'), auth = crypto.randomBytes(16).toString('base64url'), text = JSON.stringify({ title: 'Thailand', body: 'Cara Ong: dinner 🍜' });
  assert.equal(ece.decrypt(encrypt({ p256dh, auth }, text), { version: 'aes128gcm', privateKey: ua, authSecret: auth }).toString(), text);
  const v = { ...vapidKeys(), subject: 'https://example.com' }, h = await vapidAuth('https://fcm.googleapis.com/fcm/send/abc', v), [, t, k] = /^vapid t=(.+), k=(.+)$/.exec(h)!, [a, b, sig] = t.split('.');
  assert.equal(k, v.publicKey); const claims = JSON.parse(Buffer.from(b, 'base64url')); assert.equal(claims.aud, 'https://fcm.googleapis.com'); assert.ok(claims.exp > Date.now() / 1000 && claims.exp < Date.now() / 1000 + 86400);
  const pub = Buffer.from(k, 'base64url'), key = crypto.createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') } });
  assert.ok(crypto.verify('sha256', Buffer.from(`${a}.${b}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
  for (const x of ['fcm.googleapis.com', 'web.push.apple.com']) assert.match(x, PUSH_HOST); for (const x of ['evil.com', 'fcm.googleapis.com.evil.com', '127.0.0.1', 'xpush.apple.com']) assert.doesNotMatch(x, PUSH_HOST);
});

test('push: everyone gets it in their own language, with the nicknames they chose', async () => {
  const real = globalThis.fetch, got: Record<string, string> = {}, subs = ([['a', 'en'], ['b', 'zh-Hant'], ['c', null], ['d', 'zh-cn']] as [string, string | null][]).map(([n, lang]) => { const ua = crypto.createECDH('prime256v1'); return { n, lang, ua, user_id: 'abcd'.indexOf(n) + 1, p256dh: ua.generateKeys('base64url'), auth: crypto.randomBytes(16).toString('base64url'), endpoint: 'https://fcm.googleapis.com/' + n }; });
  globalThis.fetch = async (u, o) => { const s = subs.find(x => x.endpoint === u)!; got[s.n] = JSON.parse(String(ece.decrypt(Buffer.from(o!.body), { version: 'aes128gcm', privateKey: s.ua, authSecret: s.auth }))).body; return new Response(null, { status: 201 }); };
  try {
    let job: Promise<unknown> | undefined; const v = vapidKeys(), c = { var: { db: { all: async (q: string) => /aliases/.test(q) ? [{ user_id: 3, target_id: 9, name: 'Second Sis' }, { user_id: 4, target_id: 8, name: 'Someone else' }] : subs } }, env: { VAPID_PUBLIC_KEY: v.publicKey, VAPID_PRIVATE_KEY: v.privateKey }, executionCtx: { waitUntil: (p: Promise<unknown>) => { job = p; } } } as unknown as Job;
    push(c, [1, 2, 3, 4], (t, nick) => ({ title: 'x', body: t('{name} added “{title}” {amount}', { name: nick(9, 'Cara'), title: 'Dinner', amount: t('Amount needed') }) }) as ReturnType<Payload>, [9]); await job;
  } finally { globalThis.fetch = real; }
  assert.deepEqual(got, { a: 'Cara added “Dinner” Amount needed', b: 'Cara 新增了「Dinner」待補金額', c: 'Second Sis added “Dinner” Amount needed', d: 'Cara 新增了「Dinner」待补金额' });
});
