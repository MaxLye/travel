import { chromium, type BrowserContext, type Locator, type Page } from 'playwright-core';
export type User = BrowserContext & { uid: number }; // A registered person; uid is their id
// Starts Chrome. tsx wraps named functions in __name, which does not exist in the browser when evaluate runs them, so add it first
export async function launch(...args: string[]) {
  const br = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', ...args] }), make = br.newContext.bind(br);
  br.newContext = async o => { const c = await make(o); await c.addInitScript('globalThis.__name = f => f'); return c; };
  return br;
}
// Page errors and failed Vue updates count as failures, except for 4xx responses tested on purpose
export const watch = (p: Page, errs: string[], n: string | number = '') => { p.on('pageerror', e => errs.push(`${n} ${e.message}`)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(`${n} ${m.text().slice(0, 300)}`); }); p.on('response', r => { if (r.status() === 404 && !new URL(r.url()).pathname.startsWith('/api/')) errs.push(`${n} file not found ${r.url()}`); }); };
// The "⋯" next to a message: act opens it and chooses one, can only looks at the choices
export const act = async (m: Locator, k: string) => { await m.locator('.dots').click(); await m.page().click('.menu .' + k); };
export const can = async (m: Locator) => { if (!await m.locator('.dots').count()) return []; await m.locator('.dots').click(); const l = await m.page().locator('.menu button').allInnerTexts(); await m.page().keyboard.press('Escape'); await m.page().waitForSelector('.menu', { state: 'detached' }); return l; };
