import { chromium, type BrowserContext, type Locator, type Page } from 'playwright-core';
export type User = BrowserContext & { uid: number }; // 注册好的人，uid 是他的编号
// 开 Chrome。tsx 会把有名字的函式包一层 __name，交给 evaluate 的函式在浏览器里执行时没有这个，所以先补上
export async function launch(...args: string[]) {
  const br = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', ...args] }), make = br.newContext.bind(br);
  // 直接叫后端时没说语言会当成英文；测试看的是中文，所以先说是中文画面
  br.newContext = async o => { const c = await make(o), ask = c.request.fetch.bind(c.request); c.request.fetch = (u, x) => ask(u, { ...x, headers: { 'x-lang': 'zh-cn', ...x?.headers } }); await c.addInitScript('globalThis.__name = f => f'); return c; };
  return br;
}
// 程序错误与 Vue 画面更新失败都算测试失败；故意测的 4xx 回应除外
export const watch = (p: Page, errs: string[], n: string | number = '') => { p.on('pageerror', e => errs.push(`${n} ${e.message}`)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(`${n} ${m.text().slice(0, 300)}`); }); p.on('response', r => { if (r.status() === 404 && !new URL(r.url()).pathname.startsWith('/api/')) errs.push(`${n} 找不到档案 ${r.url()}`); }); };
// 讯息旁边的「⋯」：act 点开再选一项，can 只看有哪些选项
export const act = async (m: Locator, k: string) => { await m.locator('.dots').click(); await m.page().click('.menu .' + k); };
export const can = async (m: Locator) => { if (!await m.locator('.dots').count()) return []; await m.locator('.dots').click(); const l = await m.page().locator('.menu button').allInnerTexts(); await m.page().keyboard.press('Escape'); await m.page().waitForSelector('.menu', { state: 'detached' }); return l; };
