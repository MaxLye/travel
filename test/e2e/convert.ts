import type { APIResponse, BrowserContext, Page } from 'playwright-core';
import { launch, watch } from './watch.ts';
// 代管成员转成正式成员：先代管、记账，本人后来才注册加入，再由团主转过去
const [, , port, out] = process.argv, B = process.env.BASE || 'http://localhost:' + port, br = await launch(), O = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'zh-CN' };
const errs: string[] = [], reg = async (l: string, n: string) => { const c = await br.newContext(O), r = await c.request.post(B + '/api/register', { data: { login: l, name: n, password: 'tabi-kaki-1' } }); if (!r.ok()) throw new Error('注册 ' + r.status()); return c; };
const J = async (r: APIResponse) => { if (!r.ok()) throw new Error(r.url() + ' ' + await r.text()); return r.json(); }, api = (c: BrowserContext, p: string, data?: object) => c.request.post(B + '/api' + p, { data }).then(J), get = (c: BrowserContext, p: string) => c.request.get(B + '/api' + p).then(J);
const page = async (c: BrowserContext) => { const p = await c.newPage(); p.setDefaultTimeout(6000); watch(p, errs); return p; };
const eq = (n: string, a: unknown, b: unknown) => { console.log(n, a); if (a !== b) errs.push(`${n}：要 ${b}`); }, flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const A = await reg('conv-a', 'Cara Ong'), D = await reg('conv-d', 'Dan Goh'), a = await page(A);
const totals = async (p: Page) => (await p.locator('.totals>div').evaluateAll(x => x.map(d => [d.querySelector<HTMLElement>('.grow')!.innerText, d.querySelector<HTMLElement>('.net')?.innerText].join(' ')))).map(flat).join('｜');
const shot = async (n: string) => { await a.waitForTimeout(250); await a.screenshot({ path: `${out}/c-${n}.png` }); if (await a.evaluate(() => document.documentElement.scrollWidth > innerWidth)) errs.push('overflow ' + n); };
try {
  const { id: G } = await api(A, '/groups', { name: '合艾', base: 'MYR', end_date: '2026-12-31', rates: {} }), id = async (c: BrowserContext) => (await get(c, '/me')).user.id, ia = await id(A), idd = await id(D);
  await api(A, `/groups/${G}/invites`, {}); const t = (await get(A, `/groups/${G}/invites`))[0].link_token; await api(D, '/join/' + t, {});
  const { id: w } = await api(A, `/groups/${G}/wards`, { name: 'Finn Goh', guardian_id: idd }), add = (title: string, amount: string, users: number[]) => api(A, `/groups/${G}/expenses`, { title, amount, currency: 'MYR', date: '2026-12-25', payer_id: ia, users, client_key: title });
  await add('晚餐', '90', [ia, idd, w]); await add('车票', '100', [ia, idd, w]);
  const F = await reg('conv-f', 'finn goh'), f = await page(F); await f.goto(`${B}/join/${t}`); await f.click('text=的身份加入'); await f.waitForURL(/\/g\/\d+/); const iff = await id(F); await add('点心', '30.01', [ia, w, iff]); // 两个人都有份，而且零头会换人
  await a.goto(`${B}/g/${G}/members`); await a.waitForSelector('text=团员 4 人'); await a.locator('.list button', { hasText: '代管' }).click(); await shot('1-ward'); await a.click('dialog >> text=转成正式成员');
  eq('同名自动选好', await a.locator('dialog select').evaluate((x: HTMLElement & Pick<HTMLSelectElement, 'selectedOptions'>) => x.selectedOptions[0].text), 'finn goh'); await a.waitForSelector('dialog >> text=会转过去的账目'); await shot('2-preview');
  const rows = async () => (await a.locator('dialog .list>div').allInnerTexts()).map(flat).join('｜');
  eq('确认画面', await rows(), 'finn goh 现在：未付 RM 10.00 未付 RM 83.35｜Dan Goh 现在：未付 RM 136.67 未付 RM 63.33'); eq('提示', flat((await a.locator('dialog section p').allInnerTexts()).join(' ')), '有 1 笔账目两个人本来都有份，会合并成一个人付两份。 除不尽的零头会重新分配，其他人最多相差 RM 0.01。 转换后不能复原，时间线会留下记录。');
  await a.locator('dialog select').selectOption({ label: 'Dan Goh（目前的监护人）' }); console.log('改选监护人', await rows()); await a.locator('dialog select').selectOption({ label: 'finn goh' });
  await a.click('dialog >> text=确认转换'); await a.waitForSelector('#toast:has-text("已转到 finn goh 名下")'); await a.waitForSelector('text=团员 3 人'); eq('没有留在已离团', await a.locator('text=已离团').count(), 0); await shot('3-members');
  await a.locator('.list button', { hasText: 'finn goh' }).click(); await a.waitForSelector('dialog >> text=由代管成员「Finn Goh」转成正式成员'); await shot('4-record'); await a.click('dialog [aria-label=关闭]');
  await a.click('.tabs >> text=结算'); await a.waitForSelector('text=每个人的总计'); eq('结算', await totals(a), 'Cara Ong 已付 220.01 应付 73.33 应收 146.68｜Dan Goh 应付 63.33 未付 63.33｜finn goh 应付 83.35 未付 83.35'); await a.waitForTimeout(3000); await shot('5-settle');
  await a.click('.tabs >> text=记录'); await a.waitForSelector('text=把代管成员 Finn Goh 转成正式成员 finn goh'); await shot('6-log');
  await a.click('.tabs >> text=账目'); await a.click('button:has-text("点心")'); await a.click('dialog >> text=修改'); eq('合并后的比例', (await a.locator('.share input').evaluateAll((x: HTMLInputElement[]) => x.map(y => y.value))).join(), '1,2'); await a.click('dialog [aria-label=关闭]');
  await f.reload(); await f.waitForSelector('.sum'); console.log('本人首屏', flat(await f.locator('.sum').innerText()));
  // 普通团员看不到转换按钮；已移出的代管成员也能转
  const { id: w2 } = await api(A, `/groups/${G}/wards`, { name: '小二', guardian_id: idd }); await f.goto(`${B}/g/${G}/members`); await f.locator('.list button', { hasText: '小二' }).click(); await f.waitForSelector('dialog >> text=代管成员，费用由'); eq('没权限看不到按钮', await f.locator('text=转成正式成员').count(), 0);
  // 离团的人没有账目就不显示；有账目的留着
  const { id: w3 } = await api(A, `/groups/${G}/wards`, { name: '小三', guardian_id: idd }); await add('饮料', '8', [ia, w2]); await a.click('.tabs >> text=成员'); await a.waitForSelector('text=团员 5 人');
  eq('代管排在监护人下面', (await a.locator('section').first().locator('.list button').evaluateAll(x => x.map(b => (b.className ? b.className + ':' : '') + b.querySelector('h3')!.innerText))).join(), 'Cara Ong,boss:Dan Goh,kid:小二,kid last:小三,finn goh'); await shot('6-tree'); await a.emulateMedia({ colorScheme: 'dark' }); await a.setViewportSize({ width: 1100, height: 800 }); await shot('6-tree-dark'); await a.emulateMedia({ colorScheme: 'light' }); await a.setViewportSize({ width: 390, height: 844 });
  await A.request.delete(`${B}/api/groups/${G}/members/${w3}`); await a.waitForSelector('text=团员 4 人'); eq('没有账目的不显示', await a.locator('text=已离团').count(), 0);
  await A.request.delete(`${B}/api/groups/${G}/members/${w2}`); await a.waitForSelector('text=已离团'); eq('有账目的还在', await a.locator('section:has(h2:text-is("已离团")) h3').allInnerTexts().then(x => x.join()), '小二'); await a.locator('.list >> text=转成正式成员').evaluate(x => x.scrollIntoView({ block: 'center' })); await shot('7-left'); await a.click('.list >> text=转成正式成员'); eq('没有同名不会乱选', await a.inputValue('dialog select'), ''); await a.click('dialog >> text=确认转换'); eq('没选不会送出', await a.locator('dialog[open]').count(), 1);
  // 监护人名下的「含谁」：离团又没有账的小三不列，有账的小二还列
  const g = await page(D); await g.goto(`${B}/g/${G}`); await g.waitForSelector('.sum'); eq('监护人的份额', /我的份额（含小二）/.test(await g.locator('.sum').innerText()), true); await g.click('.tabs >> text=结算'); console.log('总计', await totals(g)); eq('代管接在监护人下面', await g.locator('.totals>div').evaluateAll(x => x.map(d => (d.className ? d.className + ':' : '') + d.querySelector('h3')!.innerText).join()), 'Cara Ong,boss:Dan Goh,kid last:小二,finn goh'); eq('监护人那行', /含代管 1 人/.test(await g.locator('.totals .boss').innerText()), true); eq('代管那行', flat(await g.locator('.totals .kid .grow').innerText()), '小二 代管 已离团 应付 4.00'); await g.waitForTimeout(250); await g.screenshot({ path: out + '/c-8-guard.png' });
  await a.locator('dialog select').selectOption({ label: 'finn goh' }); await a.click('dialog >> text=确认转换'); await a.waitForSelector('text=已离团', { state: 'detached' });
} catch (e) { errs.push('ERR'); console.log('ERR', (e as Error).message.split('\n').slice(0, 5).join(' ')); await a.screenshot({ path: out + '/c-err.png' }); }
console.log('ERRORS', errs); await br.close(); if (errs.length) process.exit(1);
