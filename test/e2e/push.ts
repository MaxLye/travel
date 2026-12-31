import type { Page, Response } from 'playwright-core';
import { launch, watch } from './watch.ts';
// Push settings: turning on, sending a test, turning off; what it says when not allowed, blocked, not supported or on an iPhone; the install button. The real push services can't be reached, so the browser's part is replaced by a fake
const [, , port, out] = process.argv, B = process.env.BASE || 'http://localhost:' + port, br = await launch(), errs: string[] = [], KEYS = { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) };
const eq = (n: string, got: unknown, want: unknown) => { const g = JSON.stringify(got), w = JSON.stringify(want); console.log(n, g); if (g !== w) errs.push(`${n}: ${g}, should be ${w}`); };
// Fake permission and subscription, kept in localStorage so they survive a reload
const fake = (keys: object) => {
  const W = window as unknown as { answer: string }, get = (k: string) => localStorage.getItem('fake-' + k), set = (k: string, v: string) => localStorage.setItem('fake-' + k, v);
  Object.defineProperty(Notification, 'permission', { get: () => get('perm') || 'default' }); Notification.requestPermission = async () => { set('perm', W.answer); return W.answer as NotificationPermission; };
  const sub = () => get('sub') ? { endpoint: get('sub'), toJSON: () => ({ endpoint: get('sub'), keys }), unsubscribe: async () => { localStorage.removeItem('fake-sub'); return true; } } as unknown as PushSubscription : null;
  PushManager.prototype.getSubscription = async () => sub(); PushManager.prototype.subscribe = async () => { set('sub', 'https://fcm.googleapis.com/fcm/send/e2e'); return sub()!; };
};
const open = async (login: string, o: object = {}) => { const c = await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US', ...o }); await c.request.post(B + '/api/register', { data: { login, name: 'Cara', password: 'tabi-kaki-1' } }); const p = await c.newPage(); p.setDefaultTimeout(6000); watch(p, errs, login); return p; };
const card = (p: Page) => p.locator('section.card:has(h2:text-is("Notifications"))'), sent = (p: Page, u: string) => p.waitForResponse((r: Response) => r.url().endsWith('/api' + u)).then(async r => [r.status(), r.request().postDataJSON()]);
try {
  const p = await open('push1'); await p.addInitScript(fake, KEYS); await p.goto(B + '/me'); const c = card(p);
  // Turned on, but not allowed in the browser
  await p.evaluate('answer="denied"'); await c.getByText('Turn on for this device').click(); await p.waitForSelector('text=Notifications weren’t allowed'); await c.getByText('You blocked notifications before').waitFor(); eq('no button when blocked', await c.locator('button').count(), 0);
  await p.evaluate('localStorage.removeItem("fake-perm")'); await p.reload(); await p.evaluate('answer="granted"');
  let r = sent(p, '/push'); await c.getByText('Turn on for this device').click(); eq('turned on', await r, [200, { endpoint: 'https://fcm.googleapis.com/fcm/send/e2e', keys: KEYS }]); await c.getByText('Notifications are on for this device').waitFor(); await p.screenshot({ path: out + '/push-on.png' });
  r = sent(p, '/push/test'); await c.getByText('Send a test').click(); eq('test', await r, [200, {}]);
  await p.reload(); await c.getByText('Notifications are on for this device').waitFor(); // Still on after opening it again
  r = sent(p, '/push/remove'); await c.getByText('Turn off', { exact: true }).click(); eq('turned off', await r, [200, { endpoint: 'https://fcm.googleapis.com/fcm/send/e2e' }]); await c.getByText('Turn on for this device').waitFor(); eq('cleared on the device too', await p.evaluate('[localStorage.push ?? null, localStorage.getItem("fake-sub")]'), [null, null]);
  // The install button only shows once the browser says it can be installed, and then asks
  eq('cannot be installed yet', await c.getByText('Install on this device').count(), 0); await p.evaluate(() => { const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => { localStorage.asked = 1; }, userChoice: Promise.resolve() }); dispatchEvent(e); });
  await c.getByText('Install on this device').click(); await c.getByText('Install on this device').waitFor({ state: 'detached' }); eq('asked to install', await p.evaluate('localStorage.asked'), '1');
  // A browser without support; an iPhone needs it on the home screen first
  for (const [login, userAgent, said] of [['push2', undefined, 'This browser doesn’t support notifications'], ['push3', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', 'to your Home Screen']] as const) { const q = await open(login, { userAgent }); await q.addInitScript('delete window.PushManager'); await q.goto(B + '/me'); await card(q).getByText(said).waitFor(); eq(said, await card(q).locator('button').count(), 0); }
} catch (e) { errs.push('ERR'); console.log('ERR', (e as Error).message.split('\n').slice(0, 4).join(' ')); }
console.log('ERRORS', errs); await br.close(); if (errs.length) process.exit(1);
