// Builds the guide: takes the screenshots, lays out the pages, saves a PDF, then turns each PDF page into an image for the app. npm run guide (build the site first) runs one process per language at the same time; --keep reuses the last screenshots and only redoes the layout; adding a language (such as en) builds just that one
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import sharp from 'sharp';
import { ROOT } from '../scripts/root.ts';
import { launch } from '../test/e2e/watch.ts';
import type { Lang } from '../shared/i18n/index.ts';
import { BOOKS } from './book.ts';
import { shots, type Shot } from './shots.ts';
const lang = (Object.keys(BOOKS) as Lang[]).find(l => process.argv.includes(l));
if (!lang) process.exit((await Promise.all((Object.keys(BOOKS) as Lang[]).map(l => new Promise<number>(ok => spawn(process.execPath, [...process.execArgv, ...process.argv.slice(1), l], { stdio: 'inherit' }).on('close', c => ok(c ?? 1)))))).some(Boolean) ? 1 : 0);
const { cover: COVER, chapters: CHAPTERS } = BOOKS[lang];
const W = 420, H = 800, HERE = import.meta.dirname, TMP = path.join(ROOT, 'guide/.shots', lang), OUT = path.join(ROOT, 'src/guide', lang), keep = process.argv.includes('--keep') && fs.existsSync(TMP + '/shots.json');
const info: Record<string, Shot> = keep ? JSON.parse(fs.readFileSync(TMP + '/shots.json', 'utf8')) : await shots(lang, TMP), used = new Set<string>();
const shot = (_: string, n: string, w = '372') => { const s = info[n]; if (!s) throw new Error('No such screenshot: ' + n); used.add(n); const k = Number(w) / s.w; return `<figure style="width:${w}px;height:${Math.round(s.h * k)}px"><img src="data:image/jpeg;base64,${fs.readFileSync(`${TMP}/${n}.jpg`, 'base64')}" alt="">${s.marks.map(([x, y], i) => `<i class="no" style="left:${Math.min(Number(w) - 9, Math.max(9, x * k))}px;top:${Math.max(9, y * k)}px">${i + 1}</i>`).join('')}</figure>`; };
const list = CHAPTERS.flatMap((c, i) => c.pages.map((p, j) => ({ ...p, c: i, first: !j }))), at = (i: number) => list.findIndex(p => p.c === i) + 3;
const html = `<!DOCTYPE html><html lang="${lang}"><meta charset="utf-8"><title>${COVER.foot}</title><style>${fs.readFileSync(HERE + '/guide.css', 'utf8')}</style>
<section class="page cover"><img src="data:image/png;base64,${fs.readFileSync(HERE + '/../public/logo-512.png', 'base64')}" alt=""><p class="name">${COVER.name}</p><h1>${COVER.title}</h1><p class="slogan">${COVER.slogan}</p><p class="date">${COVER.date}</p></section>
<section class="page"><h2>${COVER.toc}</h2><nav>${CHAPTERS.map((c, i) => `<a href="#p${at(i)}"><span>${c.title}</span><b>${at(i)}</b></a>`).join('')}</nav><div class="tip">${COVER.first}</div><footer><span>${COVER.foot}</span><b>2</b></footer></section>
${list.map((p, i) => `<section class="page" id="p${i + 3}"><h2>${p.title}</h2><div class="body">${p.body.replace(/\[\[(\w+)(?: (\d+))?\]\]/g, shot)}</div><footer><span>${CHAPTERS[p.c]!.title}</span><b>${i + 3}</b></footer></section>`).join('\n')}</html>`;
const spare = Object.keys(info).filter(k => !used.has(k)); if (spare.length) console.log(lang, 'unused screenshots', spare.join(' '));
const br = await launch(), p = await br.newPage({ viewport: { width: W, height: H } }); await p.setContent(html); await p.evaluate(() => document.fonts.ready);
const over = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('.page')].map((e, i) => { const b = e.querySelector('.body, nav + .tip'), f = e.querySelector('footer'); return b && f ? [i + 1, Math.round(f.getBoundingClientRect().top - b.getBoundingClientRect().bottom)] : [i + 1, 99]; })); // Distance from the content to the footer; negative means it does not fit
const bad = over.filter(([, d]) => d! < 8); console.log(lang, 'space left on each page', over.map(x => x.join(':')).join(' ')); if (bad.length) throw new Error(lang + ' these pages overflow: ' + bad.map(x => x[0]).join(', '));
fs.mkdirSync(OUT, { recursive: true }); for (const f of fs.readdirSync(OUT)) fs.rmSync(path.join(OUT, f));
await p.pdf({ path: OUT + '/guide.pdf', width: W + 'px', height: H + 'px', printBackground: true, preferCSSPageSize: true, tagged: true, outline: true }); await br.close();
const n = Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [OUT + '/guide.pdf'], { encoding: 'utf8' }))![1]); if (n !== list.length + 2) throw new Error(`The PDF has ${n} pages, expected ${list.length + 2}`);
execFileSync('pdftoppm', ['-png', '-scale-to-x', String(W * 2), '-scale-to-y', String(H * 2), OUT + '/guide.pdf', TMP + '/page']);
await Promise.all(Array.from({ length: n }, (_, i) => { const k = String(i + 1).padStart(2, '0'); return sharp(`${TMP}/page-${k}.png`).webp({ quality: 82, smartSubsample: true }).toFile(`${OUT}/${k}.webp`); }));
fs.writeFileSync(OUT + '/book.json', JSON.stringify({ w: W, h: H, chapters: [{ key: 'cover', title: COVER.toc }, ...CHAPTERS.map(({ key, title }) => ({ key, title }))], pages: [0, 0, ...list.map(x => x.c + 1)] }) + '\n');
console.log(`${lang} ${n} pages, PDF ${Math.round(fs.statSync(OUT + '/guide.pdf').size / 1024)} KB, images ${Math.round(fs.readdirSync(OUT).filter(f => f.endsWith('.webp')).reduce((s, f) => s + fs.statSync(path.join(OUT, f)).size, 0) / 1024)} KB`); process.exit(0);
