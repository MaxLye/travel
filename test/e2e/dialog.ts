import type { BrowserContextOptions } from 'playwright-core';
import { launch, watch } from './watch.ts';
import { codeAt, stepOf } from '../../worker/totp.ts';
type Box = { x: number; y: number; width: number; height: number };
// Dialogs: a click outside closes them; filled-in forms ask first; backup codes and forms being sent do not close by accident. Once on a phone and once on a computer
const [, , port, out] = process.argv, B = process.env.BASE || 'http://localhost:' + port, br = await launch(), errs: string[] = [];
const eq = (n: string, a: unknown, b: unknown) => { if (a !== b) errs.push(`${n}: ${a}, expected ${b}`); };
async function flow(kind: string, opt: BrowserContextOptions) {
  const c = await br.newContext({ locale: 'en-US', ...opt }), r = await c.request.post(B + '/api/register', { data: { login: 'dlg-' + kind, name: 'Cara', password: 'tabi-kaki-1' } }), p = await c.newPage(); if (!r.ok()) throw new Error('sign up ' + r.status());
  p.setDefaultTimeout(5000); watch(p, errs);
  const open = () => p.locator('dialog[open]').count(), box = () => p.locator('dialog[open]').last().boundingBox() as Promise<Box>, hit = (x: number, y: number) => opt.hasTouch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y);
  const out1 = async () => { const b = await box(); await hit(b.x + b.width / 2, b.y - 20); await p.waitForTimeout(120); }, is = async (n: string, want: number) => { await p.waitForTimeout(80); eq(`${kind} ${n}`, await open(), want); };
  try {
    const { id: G } = await (await c.request.post(B + '/api/groups', { data: { name: 'Hat Yai', base: 'MYR', end_date: '2026-12-31', rates: {} } })).json();
    await p.goto(`${B}/g/${G}/members`); const card = p.locator('.list button', { hasText: 'Owner' });
    await card.click(); await is('Open', 1); let b = await box(); await hit(b.x + 6, b.y + b.height - 6); await is('a click on empty space inside does not close it', 1); await out1(); await is('a click outside closes it', 0);
    if (!opt.hasTouch) for (const [n, f] of [['left', b => [b.x - 30, b.y + 40]], ['right', b => [b.x + b.width + 30, b.y + 40]], ['below', b => [b.x + 40, b.y + b.height + 30]]] as [string, (b: Box) => [number, number]][]) { await card.click(); await hit(...f(await box())); await is('click ' + n + ' side closes it', 0); }
    // Forms: close right away if untouched; ask first if filled in, and the content is still there after cancelling
    const add = () => p.click('text=Add managed member'); await add(); await out1(); await is('closes right away when empty', 0);
    await add(); await p.fill('dialog input', 'Baby'); await out1(); await is('asks first when filled in', 2); await p.screenshot({ path: `${out}/d-${kind}-ask.png` }); await out1(); await is('a click outside only closes the top one', 1); eq(kind + ' content still there', await p.inputValue('dialog input'), 'Baby');
    await out1(); await p.click('dialog >> text=Cancel'); await is('stays after cancelling', 1);
    if (!opt.hasTouch) { b = (await p.locator('dialog input').boundingBox())!; const d = await box(); await p.mouse.move(b.x + 20, b.y + 10); await p.mouse.down(); await p.mouse.move(d.x - 40, b.y + 10); await p.mouse.up(); await is('dragging a text selection outside does not close it', 1); }
    await out1(); await p.locator('dialog button:text-is("Discard")').click(); await is('closes everything after confirming', 0);
    await p.click('.tabs >> text=Expenses'); await p.click('.fab'); await p.locator('dialog .people button').first().click(); await out1(); await is('also asks when only a checkbox changed', 2); await p.locator('dialog button:text-is("Discard")').click(); await is('closing the expense', 0);
    // The native look of date fields on iPhone covers the next column, and selects without a fixed height are lower (Chrome has neither problem, so look at the styles directly)
    await p.click('.fab'); eq(kind + ' date and payer columns', await p.locator('dialog .two').first().evaluate(t => { const [d, s] = [...t.querySelectorAll<HTMLElement>('input[type=date],select')], a = d.getBoundingClientRect(), b = s.getBoundingClientRect(); return [getComputedStyle(d).appearance, String(s.computedStyleMap().get('height')), a.right <= b.left, a.top === b.top, a.height === b.height].join(); }), 'none,46px,true,true,true'); await out1(); await is('closes after reading', 0);
    // Being sent: does not close, waits for the result
    await p.click('.fab'); await p.fill('dialog input[placeholder^="e.g."]', 'Dinner'); let go!: () => void; const wait = new Promise<void>(k => { go = k; }); await p.route('**/expenses', async x => { await wait; await x.continue(); });
    await p.click('dialog form>button.main'); await out1(); await is('does not close while sending', 1); go(); await p.waitForSelector('h3:text-is("Dinner")'); await is('closes itself once saved', 0);
    // Backup codes are shown only once and must not be closed by accident
    await p.goto(B + '/me'); await p.click('text=Turn on two-step verification'); await p.fill('dialog input[type=password]', 'tabi-kaki-1'); await p.click('dialog form>button.main'); const key = await p.inputValue('dialog [aria-label="Key"]');
    await p.fill('dialog [autocomplete=one-time-code]', codeAt(key, stepOf(Date.now()))); await p.click('dialog form>button.main'); await p.waitForSelector('dialog >> text=I’ve saved them'); await out1(); await is('backup codes do not close by accident', 1); await p.click('dialog >> text=I’ve saved them'); await is('closes only with its button', 0);
    console.log(kind, 'done');
  } catch (e) { errs.push(kind + ' ERR'); console.log(kind, 'ERR', (e as Error).message.split('\n').slice(0, 5).join(' ')); await p.screenshot({ path: `${out}/d-${kind}-err.png` }); }
}
await Promise.all([flow('phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }), flow('desktop', { viewport: { width: 1200, height: 900 } })]);
console.log('ERRORS', errs); await br.close(); if (errs.length) process.exit(1);
