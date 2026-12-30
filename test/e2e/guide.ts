// 使用指南：每个地方都打得开、直接翻到相关的那一章、关掉后原本填的还在、能存成 PDF
import fs from 'node:fs';
import type { BrowserContextOptions, Page } from 'playwright-core';
import { launch, watch } from './watch.ts';
const [, , port, out] = process.argv, B = 'http://localhost:' + port, errs: string[] = [], br = await launch(), phone: BrowserContextOptions = { locale: 'zh-CN', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' };
const eq = (n: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) errs.push(`${n}：${JSON.stringify(a)}，要 ${JSON.stringify(b)}`); };
const page = async (o: BrowserContextOptions) => { const c = await br.newContext(o), p = await c.newPage(); p.setDefaultTimeout(8000); await p.route(u => u.hostname !== 'localhost', r => r.fulfill({ body: '' })); watch(p, errs); return p; };
const book = JSON.parse(fs.readFileSync('src/guide/zh-cn/book.json', 'utf8')) as { chapters: { key: string; title: string }[]; pages: number[] };
const G = 'dialog:has(.guide)', chapter = (p: Page) => p.locator(`${G} [name=chapter] option:checked`).innerText();
// 打开后看停在哪一章：正中央那一页要真的读到图，也没有超出宽度
async function look(p: Page, n: string, want: string, open: () => Promise<unknown>) {
  await open(); await p.waitForSelector(G); await p.waitForFunction(w => document.querySelector('[name=chapter] option:checked')!.textContent === w, want).catch(() => {}); eq(n, await chapter(p), want);
  await p.waitForFunction(() => { const e = document.elementsFromPoint(innerWidth / 2, innerHeight / 2).find(x => x.matches('.guide img')) as HTMLImageElement | undefined; return e?.complete && e.naturalWidth > 0 && e.decode().then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))); }).catch(() => errs.push(n + ' 图没有出来')); eq(n + ' 超出宽度', await p.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, document.querySelector('dialog:has(.guide)')!.scrollWidth <= innerWidth]), [true, true]);
}
const shut = async (p: Page) => { await p.click(G + ' [aria-label=关闭]'); await p.waitForSelector(G, { state: 'detached' }); };
try {
  const p = await page(phone), T = Object.fromEntries(book.chapters.map(c => [c.key, c.title])), api = async (u: string, data: object, method: 'post' | 'put' = 'post') => { const r = await p.context().request[method](B + '/api' + u, { headers: { Origin: B }, data }); if (!r.ok()) throw new Error(u + await r.text()); return r.json(); };
  await p.goto(B); await p.waitForSelector('[name=password]'); await look(p, '登录页', T.start!, () => p.click('text=使用指南')); await shut(p);
  await p.goto(B + '/privacy'); await look(p, '隐私说明', T.start!, () => p.click('text=使用指南')); await shut(p);
  await api('/register', { login: 'guide-a', name: '小安', password: 'tabi-kaki-1' }); const id = (await api('/groups', { name: '一个名字很长很长很长的清迈四天三夜团', base: 'MYR', end_date: '2026-12-31', rates: { THB: 8 } })).id;
  await p.goto(B); await p.waitForSelector('.top .help'); await look(p, '首页', T.cover!, () => p.click('.top .help')); eq('页数', await p.locator('.guide img').count(), book.pages.length); await p.screenshot({ path: `${out}/guide-1-cover.png` });
  // 从选单跳到每一章
  for (const [i, c] of book.chapters.entries()) await look(p, '跳到 ' + c.title, c.title, () => p.selectOption('[name=chapter]', String(i))); await shut(p);
  for (const [tab, key] of [['expenses', 'read'], ['settle', 'settle'], ['chat', 'chat'], ['album', 'chat'], ['map', 'map'], ['members', 'members'], ['activity', 'history']]) { await p.goto(`${B}/g/${id}/${tab}`); await look(p, '团里的 ' + tab, T[key!]!, () => p.click('.top .help')); if (tab === 'expenses') await p.screenshot({ path: `${out}/guide-2-read.png` }); await shut(p); }
  await p.goto(B + '/me'); await look(p, '我的资料', T.me!, () => p.click('.top .help')); await shut(p);
  // 窄手机的聊天页：标题旁边有三个按钮也放得下
  await p.setViewportSize({ width: 320, height: 640 }); await p.goto(`${B}/g/${id}/chat`); await p.waitForSelector('.composer'); eq('320 顶栏', await p.evaluate(() => { const b = [...document.querySelectorAll('.top a, .top button')].map(x => x.getBoundingClientRect()), h = document.querySelector('.top h1')!.getBoundingClientRect(); return [document.documentElement.scrollWidth <= innerWidth, b.every(r => r.right <= innerWidth && r.width >= 44), h.width >= 60]; }), [true, true, true]); await p.screenshot({ path: `${out}/guide-3-narrow.png` }); await p.setViewportSize({ width: 390, height: 844 });
  // 记账填到一半打开指南，关掉后内容还在，也不会被问要不要放弃
  await p.goto(`${B}/g/${id}/expenses`); await p.click('text=加一笔'); await p.fill('dialog input >> nth=0', '嘟嘟车'); await look(p, '记账视窗', T.expense!, () => p.click('dialog .help')); await p.screenshot({ path: `${out}/guide-4-over.png` }); await p.mouse.click(195, 10); await p.waitForSelector(G, { state: 'detached' }); eq('填到一半的还在', [await p.inputValue('dialog input >> nth=0'), await p.locator('dialog').count()], ['嘟嘟车', 1]);
  // 存成 PDF
  await p.click('dialog .help'); const [d] = await Promise.all([p.waitForEvent('download'), p.click(G + ' .guidebar .btn')]); eq('档名', d.suggestedFilename(), '同行账使用指南.pdf'); eq('是真的 PDF', fs.readFileSync(await d.path()).subarray(0, 5).toString(), '%PDF-'); eq('内容跟产生的一样', fs.readFileSync(await d.path()).equals(fs.readFileSync('src/guide/zh-cn/guide.pdf')), true); await shut(p);
  // 其他语言各看各的那一份；英文用电脑与深色看
  const st = await p.context().storageState(); for (const [lang, locale, name, close, opt] of [['zh-tw', 'zh-TW', '同行帳使用指南', '關閉', phone], ['en', 'en-US', 'Easy Travel user guide', 'Close', { viewport: { width: 1280, height: 800 }, colorScheme: 'dark' }]] as const) {
    const b = JSON.parse(fs.readFileSync(`src/guide/${lang}/book.json`, 'utf8')) as typeof book, t = b.chapters.find(c => c.key === 'settle')!.title; await api('/me/lang', { lang }, 'put'); const q = await page({ ...opt, locale, storageState: st }); await q.goto(`${B}/g/${id}/settle`); await q.waitForSelector('.totals');
    await look(q, lang + ' 结算', t, () => q.click('.top .help')); eq(lang + ' 章节', await q.locator(`${G} option`).allInnerTexts(), b.chapters.map(c => c.title)); await q.screenshot({ path: `${out}/guide-5-${lang}.png` });
    const [x] = await Promise.all([q.waitForEvent('download'), q.click(G + ' .guidebar .btn')]); eq(lang + ' 是真的 PDF', fs.readFileSync(await x.path()).subarray(0, 5).toString(), '%PDF-'); eq(lang + ' 档名', x.suggestedFilename(), name + '.pdf'); eq(lang + ' 内容', fs.readFileSync(await x.path()).equals(fs.readFileSync(`src/guide/${lang}/guide.pdf`)), true); await q.click(`${G} [aria-label="${close}"]`); await q.context().close();
  }
} catch (e) { errs.push('ERR ' + (e as Error).message.slice(0, 500)); } finally { await br.close(); }
console.log(errs.length ? errs.join('\n') : '没有问题'); process.exit(errs.length ? 1 : 0);
