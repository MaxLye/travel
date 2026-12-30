// 站长设定：找人、对外联络方式、改动记录；不是站长看不到入口也打不开
import type { BrowserContext, Page } from 'playwright-core';
import { dev } from './vite.ts';
import { launch, watch } from './watch.ts';
const [, , port, out] = process.argv, errs: string[] = [], ui = await dev(+port!), B = ui.url, br = await launch();
const eq = (n: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) errs.push(`${n}：${JSON.stringify(a)}，要 ${JSON.stringify(b)}`); }, wide = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const boss = (login: string) => new Promise<void>(r => { process.once('message', () => r()); process.send!(login); });
let last: Page | undefined;
try {
  const mk = async (login: string, name: string, width: number): Promise<[BrowserContext, Page]> => { const c = await br.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'zh-CN', timezoneId: 'Asia/Kuala_Lumpur', serviceWorkers: 'block' }); const r = await c.request.post(B + '/api/register', { headers: { Origin: B }, data: { login, name, password: 'tabi-kaki-1' } }); if (!r.ok()) throw new Error('注册 ' + r.status()); const p = await c.newPage(); p.setDefaultTimeout(9000); watch(p, errs); return [c, p]; };
  const [, b] = await mk('site-boss', '站长小安', 390), [, a] = await mk('amy-very-long-login-name@example.com', 'Amy', 320); last = b; await boss('site-boss');
  await a.goto(B + '/me'); await a.waitForSelector('text=时间显示'); eq('不是站长没有入口', await a.locator('text=站长设定').count(), 0); await a.goto(B + '/admin'); await a.waitForSelector('main >> text=找不到'); eq('不是站长看不到人', await a.locator('.list').count(), 0);
  await a.request.post(B + '/api/groups', { headers: { Origin: B }, data: { name: '合艾', base: 'MYR', rates: {}, end_date: '2026-12-31' } });
  await b.goto(B + '/me'); await b.click('text=站长设定'); await b.waitForSelector('.list >> text=Amy'); eq('分页', await b.locator('main .seg button').allInnerTexts(), ['用户', '网站设定', '改动记录']); eq('人数', await b.locator('text=一共 2 人').count(), 1); eq('站长自己没有重设', await b.locator('.list > div', { hasText: '站长小安' }).locator('button:has-text("重设密码")').count(), 0); eq('超出宽度', await wide(b), 0); await b.screenshot({ path: `${out}/admin-list.png` });
  // 对外联络方式：存好后隐私说明看得到，改动记录写得出改前改后
  await b.click('.seg >> text=网站设定'); await b.fill('[name=contact]', 'hi@example.com'); await b.screenshot({ path: `${out}/admin-site.png` }); await b.click('text=保存'); await b.waitForSelector('#toast:has-text("已保存")'); await a.goto(B + '/privacy'); await a.waitForSelector('a.mail:has-text("hi@example.com")'); eq('保存期限写得出来', /行程结束满 1 年后删除[\s\S]*聊天记录满 3 年后删除/.test(await a.locator('main').innerText()), true); await a.screenshot({ path: `${out}/admin-privacy.png`, fullPage: true });
  await b.click('.seg >> text=改动记录'); await b.waitForSelector('.tl li'); eq('改动记录', (await b.locator('.tl li').innerText()).split('\n')[0], '站长小安 改了对外联络方式'); eq('改前改后', await b.locator('.tl .chg').innerText(), '对外联络方式：空白 → hi@example.com'); await b.click('.seg >> text=用户'); await b.waitForSelector('.list >> text=Amy');
  await b.fill('input[type=search]', 'AMY-very'); await b.waitForFunction(() => document.querySelectorAll('.list > div').length === 1); await b.fill('input[type=search]', 'zzz'); await b.waitForSelector('text=找不到这个人'); await b.setViewportSize({ width: 320, height: 700 }); await b.fill('input[type=search]', ''); await b.waitForSelector('.list >> text=Amy'); eq('窄画面超出宽度', await wide(b), 0); await b.screenshot({ path: `${out}/admin-320.png` });
} catch (e) { errs.push('ERR ' + (e as Error).message.slice(0, 500)); await last?.screenshot({ path: `${out}/admin-err.png` }).catch(() => {}); } finally { await br.close(); ui.stop(); }
console.log(errs.length ? errs.join('\n') : '没有问题'); process.exit(errs.length ? 1 : 0);
