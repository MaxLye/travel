import type { APIResponse, BrowserContext } from 'playwright-core';
import { launch, watch } from './watch.ts';
// 备注名：给看不懂的名字取一个只有自己看得到的，全部画面跟着换；别人那边完全不变
const [, , port, out] = process.argv, B = process.env.BASE || 'http://localhost:' + port, br = await launch(), O = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'zh-CN' };
const errs: string[] = [], J = async (r: APIResponse) => { if (!r.ok()) throw new Error(r.url() + ' ' + await r.text()); return r.json(); }, api = (c: BrowserContext, p: string, data?: object) => c.request.post(B + '/api' + p, { data }).then(J), get = (c: BrowserContext, p: string) => c.request.get(B + '/api' + p).then(J);
const reg = async (l: string, n: string, o = O) => { const c = await br.newContext(o); await api(c, '/register', { login: l, name: n, password: 'tabi-kaki-1' }); return c; }, page = async (c: BrowserContext) => { const p = await c.newPage(); p.setDefaultTimeout(6000); watch(p, errs); return p; };
const eq = (n: string, a: unknown, b: unknown) => { console.log(n, a); if (a !== b) errs.push(`${n}：要 ${b}`); }, A = await reg('ali-a', 'Cara Ong'), D = await reg('ali-d', 'xX_dd_Xx', { ...O, viewport: { width: 1100, height: 850 }, isMobile: false }), a = await page(A), d = await page(D);
const shot = async (n: string, p = a) => { await p.waitForTimeout(250); await p.screenshot({ path: `${out}/a-${n}.png` }); if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) errs.push('overflow ' + n); };
try {
  const { id: G } = await api(A, '/groups', { name: '合艾', base: 'MYR', end_date: '2026-12-31', rates: {} }), id = async (c: BrowserContext) => (await get(c, '/me')).user.id, ia = await id(A), idd = await id(D);
  await api(A, `/groups/${G}/invites`, {}); await api(D, '/join/' + (await get(A, `/groups/${G}/invites`))[0].link_token, {}); const { id: w } = await api(A, `/groups/${G}/wards`, { name: 'zz9', guardian_id: idd });
  await api(D, `/groups/${G}/expenses`, { title: '晚餐', amount: '90', currency: 'MYR', date: '2026-12-25', payer_id: idd, users: [ia, idd, w], client_key: 'k1' });
  await api(D, `/rooms/${encodeURIComponent('g:' + G)}/messages`, { body: '大家好' }); await api(D, `/rooms/${encodeURIComponent(`d:${Math.min(ia, idd)}:${Math.max(ia, idd)}`)}/messages`, { body: '私下说' });
  const row = (t: string) => a.locator('.list button', { has: a.locator(`h3:text-is("${t}")`) }), name = async (from: string, to: string, btn = '加备注名') => { await row(from).click(); await a.click(`dialog >> text=${btn}`); await a.waitForSelector('dialog input'); eq('停在要填的那栏', await a.evaluate(() => document.activeElement!.tagName), 'INPUT'); await a.fill('dialog input', to); if (to === '二哥') await shot('2-form'); await a.click('dialog form button.main'); await a.waitForSelector('dialog', { state: 'detached' }); };
  await a.goto(`${B}/g/${G}/members`); await row('xX_dd_Xx').click(); await a.waitForSelector('dialog >> text=认不出是谁'); await shot('1-member'); await a.click('dialog [aria-label=关闭]');
  await name('xX_dd_Xx', '二哥'); await row('二哥').waitFor(); await name('zz9', '小不点'); await row('小不点').waitFor(); await shot('3-members');
  eq('成员页保留原名', /原名：xX_dd_Xx/.test(await row('二哥').innerText()) && /由二哥代管/.test(await row('小不点').innerText()), true); await row('Cara Ong').click(); await a.waitForSelector('dialog >> text=编辑我的联络方式'); eq('自己不用取', await a.locator('dialog >> text=备注名').count(), 0); await a.click('dialog [aria-label=关闭]');
  // 每个分页都换成备注名，看不到原名
  for (const [tab, want] of [['账目', '二哥付款'], ['结算', '二哥'], ['聊天', '二哥'], ['记录', '二哥']]) { await a.click(`.tabs >> text=${tab}`); await a.waitForSelector(`main >> text=${want}`); eq(tab + '没有原名', /xX_dd|zz9/.test(await a.locator('main').innerText()), false); await shot('4-' + tab); }
  await a.click('.tabs >> text=账目'); await a.click('button:has-text("晚餐")'); await a.waitForSelector('dialog .tl li'); eq('账目详情', /二哥 付款/.test(await a.locator('dialog').innerText()) && !/xX_dd|zz9/.test(await a.locator('dialog').innerText()), true); await a.click('dialog [aria-label=关闭]');
  await a.click('.fab'); eq('记账时选人', (await a.locator('dialog .people button').allInnerTexts()).map(s => s.split('\n').find(x => /二哥|小不点|Cara/.test(x))).join(), 'Cara Ong,二哥,小不点'); await a.click('dialog [aria-label=关闭]');
  await a.goto(B); await a.waitForSelector('main h3 span:text-is("二哥")'); await a.click('main h3 span:text-is("二哥")'); await a.waitForSelector('.top h1:text-is("二哥")'); await a.waitForSelector('text=私下说'); eq('私讯标题', await a.locator('.top h1').innerText(), '二哥');
  // 改代管成员时填的是大家看到的原名，不能把备注名存成他的名字
  await a.goto(`${B}/g/${G}/members`); await row('小不点').click(); await a.click('dialog button:text-is("修改")'); await a.waitForSelector('dialog[aria-label=修改代管成员] input'); eq('修改时是原名', await a.inputValue('dialog input'), 'zz9'); await a.click('dialog form button.main'); await a.waitForSelector('dialog', { state: 'detached' });
  // 对方那边完全看不出来
  await d.goto(`${B}/g/${G}/members`); await d.waitForSelector('h3:text-is("zz9")'); eq('对方的画面', /二哥|小不点/.test(await d.locator('body').innerText()), false); const seen = JSON.stringify([await get(D, '/me'), await get(D, `/groups/${G}`), await get(D, `/groups/${G}/activity?`), await get(D, `/rooms/${encodeURIComponent('g:' + G)}/messages`)]); eq('对方拿到的资料', /二哥|小不点/.test(seen), false);
  // 清空就恢复原名
  await name('二哥', '', '修改备注名'); await a.waitForSelector('#toast:has-text("已恢复原名")'); await row('xX_dd_Xx').waitFor(); eq('恢复后', await a.locator('text=原名：').count(), 1);
  // 已离团的也能取
  await A.request.delete(`${B}/api/groups/${G}/members/${w}`); await a.waitForSelector('text=已离团'); await shot('5-left'); await a.locator('section:has(h2:text-is("已离团")) >> text=备注名').last().click(); await a.waitForSelector('dialog input'); eq('离团的带入目前的备注名', await a.inputValue('dialog input'), '小不点'); await a.click('dialog [aria-label=关闭]');
} catch (e) { errs.push('ERR'); console.log('ERR', (e as Error).message.split('\n').slice(0, 5).join(' '), ((e as Error).stack!.match(/alias\.ts:\d+:\d+/) || '')[0]); await a.screenshot({ path: out + '/a-err.png' }); }
console.log('ERRORS', errs); await br.close(); if (errs.length) process.exit(1);
