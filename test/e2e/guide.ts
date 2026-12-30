// The guide: opens from everywhere at the right chapter, keeps what was being filled in, and can be saved as a PDF
import fs from 'node:fs';
import type { BrowserContextOptions, Page } from 'playwright-core';
import { launch, watch } from './watch.ts';
const [, , port, out] = process.argv, B = 'http://localhost:' + port, errs: string[] = [], br = await launch(), phone: BrowserContextOptions = { locale: 'en-US', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' };
const eq = (n: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) errs.push(`${n}: ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
const page = async (o: BrowserContextOptions) => { const c = await br.newContext(o), p = await c.newPage(); p.setDefaultTimeout(8000); await p.route(u => u.hostname !== 'localhost', r => r.fulfill({ body: '' })); watch(p, errs); return p; };
const book = JSON.parse(fs.readFileSync('src/guide/en/book.json', 'utf8')) as { chapters: { key: string; title: string }[]; pages: number[] };
const G = 'dialog:has(.guide)', chapter = (p: Page) => p.locator(`${G} [name=chapter] option:checked`).innerText();
// Which chapter it opens at: the page in the middle must really have loaded its image, without being too wide
async function look(p: Page, n: string, want: string, open: () => Promise<unknown>) {
  await open(); await p.waitForSelector(G); await p.waitForFunction(w => document.querySelector('[name=chapter] option:checked')!.textContent === w, want).catch(() => {}); eq(n, await chapter(p), want);
  await p.waitForFunction(() => { const e = document.elementsFromPoint(innerWidth / 2, innerHeight / 2).find(x => x.matches('.guide img')) as HTMLImageElement | undefined; return e?.complete && e.naturalWidth > 0 && e.decode().then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))); }).catch(() => errs.push(n + ' image did not appear')); eq(n + ' too wide', await p.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, document.querySelector('dialog:has(.guide)')!.scrollWidth <= innerWidth]), [true, true]);
}
const shut = async (p: Page) => { await p.click(G + ' [aria-label="Close"]'); await p.waitForSelector(G, { state: 'detached' }); };
try {
  const p = await page(phone), T = Object.fromEntries(book.chapters.map(c => [c.key, c.title])), api = async (u: string, data: object, method: 'post' | 'put' = 'post') => { const r = await p.context().request[method](B + '/api' + u, { headers: { Origin: B }, data }); if (!r.ok()) throw new Error(u + await r.text()); return r.json(); };
  await p.goto(B); await p.waitForSelector('[name=password]'); await look(p, 'sign-in page', T.start!, () => p.click('text=User guide')); await shut(p);
  await p.goto(B + '/privacy'); await look(p, 'Privacy', T.start!, () => p.click('text=User guide')); await shut(p);
  await api('/register', { login: 'guide-a', name: 'Ann', password: 'tabi-kaki-1' }); const id = (await api('/groups', { name: 'A long name for four days and three nights in Chiang Mai', base: 'MYR', end_date: '2026-12-31', rates: { THB: 8 } })).id;
  await p.goto(B); await p.waitForSelector('.top .help'); await look(p, 'home', T.cover!, () => p.click('.top .help')); eq('number of pages', await p.locator('.guide img').count(), book.pages.length); await p.screenshot({ path: `${out}/guide-1-cover.png` });
  // To every chapter from the menu
  for (const [i, c] of book.chapters.entries()) await look(p, 'to ' + c.title, c.title, () => p.selectOption('[name=chapter]', String(i))); await shut(p);
  for (const [tab, key] of [['expenses', 'read'], ['settle', 'settle'], ['chat', 'chat'], ['album', 'chat'], ['map', 'map'], ['members', 'members'], ['activity', 'history']]) { await p.goto(`${B}/g/${id}/${tab}`); await look(p, 'trip page ' + tab, T[key!]!, () => p.click('.top .help')); if (tab === 'expenses') await p.screenshot({ path: `${out}/guide-2-read.png` }); await shut(p); }
  await p.goto(B + '/me'); await look(p, 'My profile', T.me!, () => p.click('.top .help')); await shut(p);
  // The chat page on a narrow phone: three buttons next to the title still fit
  await p.setViewportSize({ width: 320, height: 640 }); await p.goto(`${B}/g/${id}/chat`); await p.waitForSelector('.composer'); eq('top bar at 320', await p.evaluate(() => { const b = [...document.querySelectorAll('.top a, .top button')].map(x => x.getBoundingClientRect()), h = document.querySelector('.top h1')!.getBoundingClientRect(); return [document.documentElement.scrollWidth <= innerWidth, b.every(r => r.right <= innerWidth && r.width >= 44), h.width >= 60]; }), [true, true, true]); await p.screenshot({ path: `${out}/guide-3-narrow.png` }); await p.setViewportSize({ width: 390, height: 844 });
  // Open the guide halfway through an expense: the content is still there afterwards, and it does not ask whether to discard
  await p.goto(`${B}/g/${id}/expenses`); await p.click('text=Add'); await p.fill('dialog input >> nth=0', 'Tuk-tuk'); await look(p, 'expense dialog', T.expense!, () => p.click('dialog .help')); await p.screenshot({ path: `${out}/guide-4-over.png` }); await p.mouse.click(195, 10); await p.waitForSelector(G, { state: 'detached' }); eq('what was filled in is still there', [await p.inputValue('dialog input >> nth=0'), await p.locator('dialog').count()], ['Tuk-tuk', 1]);
  // Saving as PDF
  await p.click('dialog .help'); const [d] = await Promise.all([p.waitForEvent('download'), p.click(G + ' .guidebar .btn')]); eq('file name', d.suggestedFilename(), 'Easy Travel user guide.pdf'); eq('is a real PDF', fs.readFileSync(await d.path()).subarray(0, 5).toString(), '%PDF-'); eq('the content is what was built', fs.readFileSync(await d.path()).equals(fs.readFileSync('src/guide/en/guide.pdf')), true); await shut(p);
  // Every language has its own; Simplified Chinese is checked on a computer in dark mode
  const st = await p.context().storageState(); for (const [lang, locale, name, close, opt] of [['zh-tw', 'zh-TW', '同行帳使用指南', '關閉', phone], ['zh-cn', 'zh-CN', '同行账使用指南', '关闭', { viewport: { width: 1280, height: 800 }, colorScheme: 'dark' }]] as const) {
    const b = JSON.parse(fs.readFileSync(`src/guide/${lang}/book.json`, 'utf8')) as typeof book, t = b.chapters.find(c => c.key === 'settle')!.title; await api('/me/lang', { lang }, 'put'); const q = await page({ ...opt, locale, storageState: st }); await q.goto(`${B}/g/${id}/settle`); await q.waitForSelector('.totals');
    await look(q, lang + ' settle up', t, () => q.click('.top .help')); eq(lang + ' chapters', await q.locator(`${G} option`).allInnerTexts(), b.chapters.map(c => c.title)); await q.screenshot({ path: `${out}/guide-5-${lang}.png` });
    const [x] = await Promise.all([q.waitForEvent('download'), q.click(G + ' .guidebar .btn')]); eq(lang + ' is a real PDF', fs.readFileSync(await x.path()).subarray(0, 5).toString(), '%PDF-'); eq(lang + ' file name', x.suggestedFilename(), name + '.pdf'); eq(lang + ' content', fs.readFileSync(await x.path()).equals(fs.readFileSync(`src/guide/${lang}/guide.pdf`)), true); await q.click(`${G} [aria-label="${close}"]`); await q.context().close();
  }
} catch (e) { errs.push('ERR ' + (e as Error).message.slice(0, 500)); } finally { await br.close(); }
console.log(errs.length ? errs.join('\n') : 'no problems'); process.exit(errs.length ? 1 : 0);
