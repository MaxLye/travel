import type { BrowserContextOptions } from 'playwright-core';
import { launch, watch } from './watch.ts';
import { codeAt, stepOf } from '../../worker/totp.ts';
type Box = { x: number; y: number; width: number; height: number };
// 视窗：点外面关掉；填过的表单先问；备用码与正在送出时不会误关。手机与电脑各跑一次
const [, , port, out] = process.argv, B = process.env.BASE || 'http://localhost:' + port, br = await launch(), errs: string[] = [];
const eq = (n: string, a: unknown, b: unknown) => { if (a !== b) errs.push(`${n}：${a}，要 ${b}`); };
async function flow(kind: string, opt: BrowserContextOptions) {
  const c = await br.newContext({ locale: 'zh-CN', ...opt }), r = await c.request.post(B + '/api/register', { data: { login: 'dlg-' + kind, name: 'Cara', password: 'tabi-kaki-1' } }), p = await c.newPage(); if (!r.ok()) throw new Error('注册 ' + r.status());
  p.setDefaultTimeout(5000); watch(p, errs);
  const open = () => p.locator('dialog[open]').count(), box = () => p.locator('dialog[open]').last().boundingBox() as Promise<Box>, hit = (x: number, y: number) => opt.hasTouch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y);
  const out1 = async () => { const b = await box(); await hit(b.x + b.width / 2, b.y - 20); await p.waitForTimeout(120); }, is = async (n: string, want: number) => { await p.waitForTimeout(80); eq(`${kind} ${n}`, await open(), want); };
  try {
    const { id: G } = await (await c.request.post(B + '/api/groups', { data: { name: '合艾', base: 'MYR', end_date: '2026-12-31', rates: {} } })).json();
    await p.goto(`${B}/g/${G}/members`); const card = p.locator('.list button', { hasText: '团主' });
    await card.click(); await is('打开', 1); let b = await box(); await hit(b.x + 6, b.y + b.height - 6); await is('点里面的空白不关', 1); await out1(); await is('点外面关掉', 0);
    if (!opt.hasTouch) for (const [n, f] of [['左', b => [b.x - 30, b.y + 40]], ['右', b => [b.x + b.width + 30, b.y + 40]], ['下', b => [b.x + 40, b.y + b.height + 30]]] as [string, (b: Box) => [number, number]][]) { await card.click(); await hit(...f(await box())); await is('点' + n + '边关掉', 0); }
    // 表单：没动过就直接关；填过先问，取消时内容还在
    const add = () => p.click('text=加代管成员'); await add(); await out1(); await is('没填过直接关', 0);
    await add(); await p.fill('dialog input', '宝宝'); await out1(); await is('填过先问', 2); await p.screenshot({ path: `${out}/d-${kind}-ask.png` }); await out1(); await is('点外面只关最上层', 1); eq(kind + ' 内容还在', await p.inputValue('dialog input'), '宝宝');
    await out1(); await p.click('dialog >> text=取消'); await is('取消后留着', 1);
    if (!opt.hasTouch) { b = (await p.locator('dialog input').boundingBox())!; const d = await box(); await p.mouse.move(b.x + 20, b.y + 10); await p.mouse.down(); await p.mouse.move(d.x - 40, b.y + 10); await p.mouse.up(); await is('选取文字拖到外面不关', 1); }
    await out1(); await p.locator('dialog button:text-is("关掉")').click(); await is('确认后全部关掉', 0);
    await p.click('.tabs >> text=账目'); await p.click('.fab'); await p.locator('dialog .people button').first().click(); await out1(); await is('只改了勾选也先问', 2); await p.locator('dialog button:text-is("关掉")').click(); await is('关掉账目', 0);
    // iPhone 的日期栏用原生外观会盖到旁边那一栏，下拉选单没写死高度会比较矮（Chrome 没有这两条规则，所以直接看样式）
    await p.click('.fab'); eq(kind + ' 日期与付款人两栏', await p.locator('dialog .two').first().evaluate(t => { const [d, s] = [...t.querySelectorAll<HTMLElement>('input[type=date],select')], a = d.getBoundingClientRect(), b = s.getBoundingClientRect(); return [getComputedStyle(d).appearance, String(s.computedStyleMap().get('height')), a.right <= b.left, a.top === b.top, a.height === b.height].join(); }), 'none,46px,true,true,true'); await out1(); await is('看完关掉', 0);
    // 正在送出：不关，等结果
    await p.click('.fab'); await p.fill('dialog input[placeholder^="例如"]', '晚餐'); let go!: () => void; const wait = new Promise<void>(k => { go = k; }); await p.route('**/expenses', async x => { await wait; await x.continue(); });
    await p.click('dialog form>button.main'); await out1(); await is('送出中不关', 1); go(); await p.waitForSelector('h3:text-is("晚餐")'); await is('存好自己关', 0);
    // 备用码只显示一次，不能误关
    await p.goto(B + '/me'); await p.click('text=开启两步验证'); await p.fill('dialog input[type=password]', 'tabi-kaki-1'); await p.click('dialog form>button.main'); const key = await p.inputValue('dialog [aria-label=金钥]');
    await p.fill('dialog [autocomplete=one-time-code]', codeAt(key, stepOf(Date.now()))); await p.click('dialog form>button.main'); await p.waitForSelector('dialog >> text=我存好了'); await out1(); await is('备用码不会误关', 1); await p.click('dialog >> text=我存好了'); await is('按存好了才关', 0);
    console.log(kind, '完成');
  } catch (e) { errs.push(kind + ' ERR'); console.log(kind, 'ERR', (e as Error).message.split('\n').slice(0, 5).join(' ')); await p.screenshot({ path: `${out}/d-${kind}-err.png` }); }
}
await Promise.all([flow('phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }), flow('desktop', { viewport: { width: 1200, height: 900 } })]);
console.log('ERRORS', errs); await br.close(); if (errs.length) process.exit(1);
