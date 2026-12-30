import fs from 'node:fs';
import type { Download, Page } from 'playwright-core';
import { launch, watch } from './watch.ts';
declare global { interface Window { no?: number; realCanvas?: number } var shared: string[] }
// 照片：拖进视窗、剪贴簿贴上；打字栏位贴文字不受影响；不是照片会说明
const [, , port, out] = process.argv, B = process.env.BASE || 'http://localhost:' + port, br = await launch(), errs: string[] = [];
const eq = (n: string, a: unknown, b: unknown) => { if (a !== b) errs.push(`${n}：${a}，要 ${b}`); }, c = await br.newContext({ locale: 'zh-CN', viewport: { width: 1200, height: 900 } }), p = await c.newPage(); p.setDefaultTimeout(5000); watch(p, errs);
// 用真的图片档产生事件；types 另外指定时模拟从表格复制（同时有文字和图片）
const send = (kind: string, sel: string, files: string[], text?: string) => p.evaluate(async ([kind, sel, files, text]) => {
  const d = new DataTransfer(); for (const n of files) { let blob; if (/\.(png|jpg)$/.test(n)) { const v = document.createElement('canvas'); v.width = 600; v.height = 400; const g = v.getContext('2d')!; g.fillStyle = '#c9a'; g.fillRect(0, 0, 600, 400); g.fillStyle = '#123'; g.font = '60px sans-serif'; g.fillText(n, 40, 200); blob = await new Promise<Blob | null>(r => v.toBlob(r, 'image/png')); } else blob = new Blob(['hi']); d.items.add(new File([blob!], n, { type: /\.(png|jpg)$/.test(n) ? 'image/png' : 'text/plain' })); }
  if (text) d.setData('text/plain', text); const el = document.querySelector(sel)!, e = kind === 'paste' ? new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: d }) : new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer: d }); el.dispatchEvent(e); return e.defaultPrevented;
}, [kind, sel, files, text] as const);
const thumbs = async (n: string, want: number) => { await p.waitForFunction(w => [...document.querySelectorAll('dialog[open]')].at(-1)!.querySelectorAll('.thumb img').length === w, want).catch(() => {}); eq(n, await p.locator('dialog[open]').last().locator('.thumb img').count(), want); };
try {
  await c.request.post(B + '/api/register', { data: { login: 'drop', name: 'Cara', password: 'tabi-kaki-1' } }); const { id: G } = await (await c.request.post(B + '/api/groups', { data: { name: '合艾', base: 'MYR', end_date: '2026-12-31', rates: {} } })).json();
  await p.goto(`${B}/g/${G}`); await p.click('.fab'); await p.waitForSelector('dialog >> text=也可以把照片拖进来');
  // 记账表单
  eq('拖过来时接受', await send('dragover', 'dialog form', ['a.png']), true); await p.waitForSelector('dialog >> text=放开加入'); await p.screenshot({ path: out + '/p-over.png' });
  await send('drop', 'dialog form', ['a.png', 'b.png']); await thumbs('拖两张', 2); eq('提示收起来', await p.locator('dialog[data-drop]').count(), 0);
  eq('贴上图片', await send('paste', 'dialog input', ['c.png']), true); await thumbs('贴一张', 3); eq('贴文字不拦', await send('paste', 'dialog input', ['x.png'], '晚餐'), false); await thumbs('贴文字不加照片', 3);
  await send('drop', 'dialog form', ['a.txt']); await p.waitForSelector('#toast:has-text("这里只能加照片")'); await thumbs('不是照片', 3);
  await p.mouse.click(5, 5); await p.waitForSelector('dialog >> text=还没保存，要关掉吗？'); await send('paste', 'dialog', ['z.png']); await p.locator('dialog button:text-is("取消")').click(); await thumbs('上层视窗开着时不收', 3);
  await p.locator('dialog .thumbs').scrollIntoViewIfNeeded(); await p.waitForTimeout(150); await p.screenshot({ path: out + '/p-form.png' }); await p.fill('dialog input[placeholder^="例如"]', '晚餐'); await p.click('dialog form>button.main'); await p.waitForSelector('text=3 张照片');
  // 已存好的账目：直接上传；超过上限只加到满
  await p.click('main button:has-text("晚餐")'); await thumbs('存好三张', 3); await send('drop', 'dialog', ['d.png']); await thumbs('详情拖一张', 4); await send('paste', 'dialog', ['e.png']); await thumbs('详情贴一张', 5); await p.waitForTimeout(300); await p.screenshot({ path: out + '/p-detail.png' });
  await p.locator('dialog .head button:last-child').click(); eq('没有加照片的地方时不拦贴上', await send('paste', 'body', ['f.png']), false);
  // 登记还款也能拖和贴
  await p.click('.tabs >> text=结算'); await p.click('text=登记还款'); await p.waitForSelector('dialog[aria-label=登记还款]'); await send('drop', 'dialog form', ['a.png']); await thumbs('还款拖一张', 1); await send('paste', 'dialog input', ['b.png']); await thumbs('还款贴一张', 2);
  // 没有「加照片」的视窗：档案掉进来也不会离开页面
  await p.goto(`${B}/g/${G}/members`); await p.click('text=加代管成员'); eq('不会离开页面', await send('drop', 'dialog', ['a.png']), true);
  // 聊天：先预览，按发送才传；对方马上看得到；传出去的只有 WebP
  const up: string[] = []; p.on('request', r => { if (/\/image\?/.test(r.url())) up.push(r.headers()['content-type']); });
  await c.request.post(`${B}/api/groups/${G}/invites`, { data: {} }); const t = (await (await c.request.get(`${B}/api/groups/${G}/invites`)).json())[0].link_token, d = await br.newContext({ locale: 'en-US', viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await d.request.post(B + '/api/register', { data: { login: 'drop2', name: 'Dan', password: 'tabi-kaki-1' }, headers: { 'x-lang': 'en' } }); await d.request.post(`${B}/api/join/${t}`, { data: {} });
  const q = await d.newPage(); q.setDefaultTimeout(5000); watch(q, errs, '对方'); await q.goto(`${B}/g/${G}/chat`); await q.waitForSelector('textarea');
  await p.goto(`${B}/g/${G}/chat`); await p.waitForSelector('textarea'); await send('dragover', '.msgs', ['a.png']); await p.waitForSelector('.composer.over'); await p.screenshot({ path: out + '/p-chat-over.png' });
  const pend = async (n: string, want: number) => { await p.waitForFunction(w => document.querySelectorAll('.pend .thumb img').length === w, want).catch(() => {}); eq(n, await p.locator('.pend .thumb img').count(), want); };
  await send('drop', '.msgs', ['a.png']); await pend('聊天拖一张', 1); eq('聊天贴图片', await send('paste', 'textarea', ['b.png']), true); await pend('聊天贴一张', 2); eq('聊天贴文字不拦', await send('paste', 'textarea', ['x.png'], '你好'), false); await pend('还是两张', 2);
  await p.locator('.composer input[type=file]').setInputFiles([1, 2].map(i => ({ name: i + '.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') }))); await pend('选档两张', 4);
  await p.locator('.pend .del').last().click(); await p.locator('.pend .del').last().click(); await pend('移除两张', 2); eq('还没按发送就没有传', up.length, 0); await p.fill('textarea', '车站的照片'); await p.waitForTimeout(150); await p.screenshot({ path: out + '/p-chat-pending.png' });
  await p.press('textarea', 'Enter'); await p.waitForSelector('.bub:text-is("车站的照片")'); eq('传出去的格式', up.join(), 'image/webp,image/webp'); eq('自己看到', await p.locator('.pic img').count(), 2); await pend('送出后清空', 0);
  await q.waitForSelector('.bub:text-is("车站的照片")'); eq('对方看到', await q.locator('.pic img').count(), 2); const ok = (x: Page) => x.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>('.pic img')].every(i => i.complete && i.naturalWidth)); await ok(q); await ok(p);
  eq('存的格式', await p.evaluate(async () => { const r = await fetch(document.querySelector<HTMLImageElement>('.pic img')!.src), b = new Uint8Array(await r.arrayBuffer()); return r.headers.get('content-type') + ' ' + String.fromCharCode(...b.slice(8, 12)); }), 'image/webp WEBP');
  await p.screenshot({ path: out + '/p-chat.png' }); await q.screenshot({ path: out + '/p-chat-en.png' }); await q.locator('.pic').first().click(); await q.waitForSelector('dialog .photo'); eq('大图没有变形', await q.locator('dialog .photo').evaluate(i => (i.clientWidth / i.clientHeight).toFixed(1)), '1.5'); eq('看大图不圈关闭', await q.evaluate(() => document.activeElement!.tagName), 'DIALOG'); await q.waitForTimeout(200); await q.screenshot({ path: out + '/p-chat-big.png' });
  // 下载：存下来的和看到的一样；没网络时，看过的也能存；iPhone 开分享选单，自己取消不算失败；读不到会说明
  const id = (await q.locator('dialog .photo').getAttribute('src'))!.match(/\d+/)![0], real = Buffer.from(await (await q.request.get(`${B}/api/image/${id}`)).body()), save = async () => (await Promise.all([q.waitForEvent('download'), q.click('dialog >> text=Download')]))[0], same = async (d: Download) => [d.suggestedFilename(), fs.readFileSync(await d.path()).equals(real)].join();
  eq('下载', await same(await save()), `Photo-${id}.webp,true`); await q.context().setOffline(true); eq('没网络也能存', await same(await save()), `Photo-${id}.webp,true`); await q.context().setOffline(false);
  const ios = await br.newContext({ locale: 'zh-CN', storageState: await c.storageState(), serviceWorkers: 'block', viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' }), i = await ios.newPage(); i.setDefaultTimeout(5000);
  await i.addInitScript(() => { window.shared = []; navigator.canShare = d => d!.files?.length === 1; navigator.share = async (d: { files: File[] }) => { shared.push(`${d.files[0].name},${d.files[0].type},${d.files[0].size}`); if (window.no) throw new DOMException('x', 'AbortError'); }; });
  await i.goto(`${B}/g/${G}/chat`); await i.waitForSelector('.pic img'); const big = async () => { await i.locator('.pic').first().click(); await i.waitForSelector('dialog .photo'); }; await big(); await i.waitForTimeout(200); await i.screenshot({ path: out + '/p-chat-save.png' }); let files = 0; i.on('download', () => files++);
  await i.click('dialog >> text=下载'); await i.waitForFunction(() => shared.length === 1); eq('iPhone 分享', await i.evaluate(() => shared[0]), `图片-${id}.webp,image/webp,${real.length}`); await i.evaluate(() => { window.no = 1; }); await i.click('dialog >> text=下载'); await i.waitForFunction(() => shared.length === 2); await i.waitForTimeout(200); eq('取消分享不当失败', [files, await i.locator('#toast').innerText()].join(), '0,');
  await i.click('dialog .head button:last-child'); await i.route('**/api/image/*', r => r.abort()); await big(); await i.click('dialog >> text=下载'); await i.waitForSelector('#toast:has-text("图片下载失败")'); await ios.close();
  // Safari 不会产生 WebP（会偷偷给 PNG）：改用载入的转换程序，结果一样是 WebP
  await p.evaluate(() => { const o = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (f, t, k) { return o.call(this, f, t === 'image/webp' ? 'image/png' : t, k); }; });
  await p.evaluate(() => { window.realCanvas = 1; }); const wasm = p.waitForResponse(r => /\.wasm$/.test(r.url()) && r.ok()); await p.locator('.composer input[type=file]').setInputFiles([{ name: 's.jpg', mimeType: 'image/jpeg', buffer: await p.screenshot({ type: 'jpeg' }) }]); await wasm; await pend('Safari 也能加', 1);
  const three = p.waitForResponse(r => /\/image\?/.test(r.url())); await p.click('[aria-label=发送]'); const m3 = await (await three).json(); eq('Safari 传出去的格式', up.at(-1), 'image/webp'); eq('Safari 图片宽高', `${m3.w}x${m3.h}`, '1200x900'); await q.click('dialog .head button:last-child'); await q.waitForFunction(() => document.querySelectorAll('.pic img').length === 3); await ok(q); await q.waitForTimeout(150); await q.screenshot({ path: out + '/p-chat-safari.png' });
  // 传到一半断线：排队显示「待同步」，恢复后自动送出，也不会多一张
  const had = await p.locator('.pic img').count(); await p.route('**/image?*', r => r.abort()); await send('paste', 'body', ['r.png']); await pend('断线前', 1); await p.click('[aria-label=发送]'); await p.waitForSelector('.pic.later img'); await p.waitForSelector('.msg .tag.sync:has-text("待同步")'); await pend('已排队', 0);
  await p.unroute('**/image?*'); await p.waitForSelector('.pic.later', { state: 'detached', timeout: 9000 }); await p.waitForSelector('.syncbar', { state: 'detached' }); eq('自动送出一张', await p.locator('.pic img').count(), had + 1);
  console.log('拖拉、贴上与聊天图片 完成');
} catch (e) { errs.push('ERR'); console.log('ERR', (e as Error).message.split('\n').slice(0, 5).join(' ')); await p.screenshot({ path: out + '/p-err.png' }); }
console.log('ERRORS', errs); await br.close(); if (errs.length) process.exit(1);
