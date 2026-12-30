// 重设密码：站长给临时密码，对方所有装置都登出；用它登录后要先设自己的新密码，有两步验证的还要验证码
import type { BrowserContext, Page } from 'playwright-core';
import { codeAt, stepOf } from '../../worker/totp.ts';
import { dev } from './vite.ts';
import { launch, watch } from './watch.ts';
const [, , port, out] = process.argv, errs: string[] = [], ui = await dev(+port!), B = ui.url, br = await launch(), P = 'tabi-kaki-1', NEW = 'teh-tarik-9-kaw', TEMP = /^[a-hjkmnp-z2-9]{4}(-[a-hjkmnp-z2-9]{4}){2}$/;
const eq = (n: string, a: unknown, b: unknown) => { a = JSON.stringify(a); b = JSON.stringify(b); console.log(n, a); if (a !== b) errs.push(`${n}：${a}，要 ${b}`); }, wide = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('dialog')].some(d => d.scrollWidth > d.clientWidth));
let last: Page | undefined; const LONG = 'amy-very-long-login-name-for-testing@example.com';
try {
  const open = async (width = 390, dark = false): Promise<[BrowserContext, Page]> => { const c = await br.newContext({ viewport: { width, height: 780 }, deviceScaleFactor: 2, isMobile: width < 900, hasTouch: width < 900, colorScheme: dark ? 'dark' : 'light', locale: 'zh-CN', timezoneId: 'Asia/Kuala_Lumpur', serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] }), p = await c.newPage(); p.setDefaultTimeout(9000); watch(p, errs); return [c, p]; };
  const api = async (c: BrowserContext, u: string, data: object) => { const r = await c.request.post(B + '/api' + u, { headers: { Origin: B }, data }); if (!r.ok()) throw new Error(u + ' ' + r.status() + ' ' + await r.text()); return r.json(); }, reg = (c: BrowserContext, login: string, name: string) => api(c, '/register', { login, name, password: P });
  const [bc, b] = await open(), [ac, a] = await open(320), [dc, d] = await open(1200, true); await reg(bc, 'site-boss', '站长小安'); await reg(ac, LONG, 'Amy'); await reg(dc, 'dan', '阿丹'); const { secret } = await api(dc, '/me/2fa/setup', { password: P }), t = stepOf(Date.now()); await api(dc, '/me/2fa/enable', { code: codeAt(secret, t - 1) });
  await new Promise<void>(r => { process.once('message', () => r()); process.send!('site-boss'); }); const shot = async (p: Page, n: string) => { await p.waitForTimeout(250); await p.screenshot({ path: `${out}/rs-${n}.png`, style: '#toast{display:none}' }); eq('没有超出 ' + n, await wide(p), false); };
  await a.goto(B); await a.waitForSelector('h2:has-text("我的团")');

  // 站长：点那个人 → 重设 → 输入自己的密码 → 看到一组临时密码
  last = b; await b.goto(B + '/me'); await b.click('text=站长设定'); await b.waitForSelector('.list >> text=Amy');
  const reset = async (name: string) => { await b.locator('.list > div', { hasText: name }).locator('button').last().click(); await b.waitForSelector(`dialog[aria-label="重设 ${name} 的密码？"]`); };
  await reset('Amy'); await shot(b, 'ask'); await b.fill('dialog input[type=password]', 'wrong-one-1'); await b.locator('dialog').last().locator('.btn.bad').click(); await b.waitForSelector('#toast:has-text("密码不正确")'); await a.reload(); await a.waitForSelector('h2:has-text("我的团")'); // 站长的密码打错，什么都没发生
  await b.fill('dialog input[type=password]', P); await b.locator('dialog').last().locator('.btn.bad').click(); await b.waitForSelector('dialog .codes.one'); eq('只剩临时密码的视窗', await b.locator('dialog').count(), 1); const temp = (await b.locator('dialog .codes li').innerText()).trim(); eq('临时密码的样子', TEMP.test(temp), true); eq('没有两步验证就不提', await b.locator('dialog .keepbar').count(), 0); await shot(b, 'temp');
  await b.mouse.click(10, 10); await b.waitForTimeout(100); eq('点外面不会关掉', await b.locator('dialog').count(), 1); await b.click('dialog >> text=复制给对方的话'); await b.waitForSelector('#toast:has-text("已复制")'); eq('复制的话', (await b.evaluate(() => navigator.clipboard.readText())).split('\n'), ['你的同行账密码已经重设了。', '网址：' + B, '账号：' + LONG, '临时密码：' + temp, '3 天内用它登录，再设你自己的新密码。']); await b.click('dialog >> text=传好了'); await b.waitForSelector('dialog', { state: 'detached' });

  // 对方：原本的装置登出；旧密码不能用；临时密码登录后要先设新的
  last = a; await a.reload(); await a.waitForSelector('text=一起旅行，账目清清楚楚'); const login = async (p: Page, l: string, w: string) => { await p.fill('[name=login]', l); await p.fill('[name=password]', w); await p.click('main form button.main, form button.main'); }; await login(a, LONG, P); await a.waitForSelector('#toast:has-text("账号或密码不正确")'); await login(a, LONG, temp); await a.waitForSelector('text=设一个新密码'); eq('停在新密码栏', await a.evaluate(() => document.activeElement?.getAttribute('name')), 'new-password'); await shot(a, 'new-320');
  await a.fill('[name=new-password]', 'password123'); await a.click('form button.main'); await a.waitForSelector('#toast:has-text("太容易被猜到")'); await a.reload(); await a.waitForSelector('[name=login]'); // 没设新密码，重新整理就要从头来
  await login(a, LONG, temp); await a.fill('[name=new-password]', temp); await a.click('form button.main'); await a.waitForSelector('#toast:has-text("不能跟临时密码一样")'); await a.fill('[name=new-password]', NEW); await a.click('form button.main'); await a.waitForSelector('h2:has-text("我的团")'); await a.reload(); await a.waitForSelector('h2:has-text("我的团")');

  // 有两步验证的（电脑、深色）：先验证码，再设新密码
  last = b; await reset('阿丹'); await b.fill('dialog input[type=password]', P); await b.locator('dialog').last().locator('.btn.bad').click(); await b.waitForSelector('dialog .codes.one'); await b.waitForSelector('dialog .keepbar:has-text("对方有开两步验证")'); await shot(b, 'temp-2fa'); const two = (await b.locator('dialog .codes li').innerText()).trim(); await b.click('dialog >> text=传好了');
  last = d; await d.goto(B); await login(d, 'dan', two); await d.waitForSelector('h2:has-text("两步验证")'); await d.fill('[autocomplete=one-time-code]', codeAt(secret, t)); await d.click('form button.main'); await d.waitForSelector('text=设一个新密码'); await shot(d, 'new-pc'); await d.fill('[name=new-password]', NEW); await d.click('form button.main'); await d.waitForSelector('h2:has-text("我的团")');

  // 记录写得出是谁重设的；英文窄画面
  last = b; await b.click('.seg >> text=改动记录'); await b.waitForSelector('.tl li'); eq('改动记录', await b.locator('.tl li > div:first-child').allInnerTexts(), ['站长小安 重设了 阿丹 的密码', '站长小安 重设了 Amy 的密码']);
  await b.setViewportSize({ width: 320, height: 640 }); await b.request.put(B + '/api/me/lang', { headers: { Origin: B }, data: { lang: 'en' } }); await b.goto(B + '/admin?tab=people'); await b.waitForSelector('.list >> text=Amy'); await shot(b, 'en-320'); await b.locator('.list > div', { hasText: 'Amy' }).locator('button').last().click(); await b.fill('dialog input[type=password]', P); await b.locator('dialog').last().locator('.btn.bad').click(); await b.waitForSelector('dialog .codes.one'); await shot(b, 'en-temp-320');
} catch (e) { errs.push('ERR ' + (e as Error).message.slice(0, 600) + ((e as Error).stack!.match(/reset\.ts:\d+:\d+/) || '')); await last?.screenshot({ path: `${out}/rs-err.png` }).catch(() => {}); } finally { await br.close(); ui.stop(); }
console.log(errs.length ? errs.join('\n') : '没有问题'); process.exit(errs.length ? 1 : 0);
