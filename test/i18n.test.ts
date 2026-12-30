import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DICT, FIRST, LANGS, pickLang, toLang, translate, type Lang } from '../shared/i18n/index.ts';

// 画面与后端给人看的中文都要写成 '…'（简体原文），而且每种语言都有翻译
const CJK = /[\p{Script=Han}\u3000-\u303f\uff00-\uffef]/u, SKIP = /worker\/(backup|index|config)\.ts$|shared\/i18n\//; // 只写进记录档的不用翻
const SET = new Set(['日一二三四五六']); // 查表用的字
const TOKEN = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|`(?:[^`\\]|\\.)*`|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|\/(?![/*\s])(?:[^/\\\n[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[gimsuy]*/g;
export function scan() {
  const keys = new Map<string, string>(), raw: string[] = [];
  const lits = (s: string, f: string) => s.replace(/'((?:[^'\\\n]|\\.)*)'/g, (_, x) => { x = x.replace(/\\(.)/g, '$1'); if (CJK.test(x) && !SET.has(x)) keys.set(x, f); return ''; });
  const left = (s: string, f: string) => { const m = s.match(/.{0,30}[\p{Script=Han}\u3000-\u303f\uff00-\uffef].{0,40}/u); if (m) raw.push(`${f}: ${m[0]}`); };
  const js = (s: string, f: string) => { for (const [m] of s.matchAll(TOKEN)) if (m[0] === "'") lits(m, f); else if (m[0] === '`') left(lits(m, f), f); else if (m[0] === '"') left(m, f); };
  for (const dir of ['src', 'worker', 'shared']) for (const n of fs.readdirSync(dir, { recursive: true }) as string[]) {
    const f = path.join(dir, n); if (!/\.(ts|vue)$/.test(f) || SKIP.test(f)) continue;
    let s = fs.readFileSync(f, 'utf8');
    if (f.endsWith('.vue')) { s = s.replace(/<script[^>]*>([\s\S]*?)<\/script>/g, (_, x) => { js(x, f); return ''; }); left(lits(s.replace(/<!--[\s\S]*?-->/g, ''), f), f); } else js(s, f);
  }
  return { keys, raw };
}
const holes = (s: string) => [...new Set([...s.matchAll(/\{@?\w+\}/g)].map(m => m[0]))].sort().join();

test('没有漏翻的文字', () => {
  const { keys, raw } = scan(); assert.deepEqual(raw, [], '这些中文没有写成可翻译的样子'); assert.ok(keys.size > 300);
  for (const [lang, d] of Object.entries(DICT)) {
    assert.deepEqual([...keys].filter(([k]) => !Object.hasOwn(d, k)).map(([k, f]) => `${f}: ${k}`), [], `${lang} 漏翻`);
    assert.deepEqual(Object.keys(d).filter(k => !keys.has(k)), [], `${lang} 多出来、已经没用到的`);
    for (const [k, v] of Object.entries(d)) { assert.ok(v.trim() || k === v, k); for (const one of v.split(' || ')) assert.equal(holes(one), holes(k), `${lang}：${k}`); if (v.includes(' || ')) assert.match(k, /\{n\}/); }
  }
  for (const [k, v] of Object.entries(DICT.en!)) assert.ok(!CJK.test(v), `英文里有中文：${k}`);
});

test('代入文字与挑选语言', () => {
  assert.equal(translate('zh-cn', '关闭#off'), '关闭'); assert.equal(translate('en', '{n} 人', { n: 1 }), '1 person'); assert.equal(translate('en', '{n} 人', { n: 2 }), '2 people');
  assert.equal(translate('en', '「{title}」', { title: '{n} $& 晚餐' }), '“{n} $& 晚餐”'); // 使用者打的字不会再被代入
  assert.equal(translate('en', '请填写{@name}', { name: '名字' }), 'Please fill in “Name”.'); assert.equal(translate('xx' as Lang, '名字'), '名字'); assert.equal(translate('en', 'constructor'), 'constructor');
  for (const [l, w] of [[['zh-CN'], 'zh-cn'], [['zh'], 'zh-cn'], [['zh-SG', 'en'], 'zh-cn'], [['zh-TW'], 'zh-tw'], [['zh-HK'], 'zh-tw'], [['zh-Hant-MY'], 'zh-tw'], [['en-US', 'zh-CN'], 'en'], [['ms-MY', 'zh-CN'], 'zh-cn'], [['th'], 'en'], [undefined, 'en']] as [string[] | undefined, string][]) assert.equal(pickLang(l), w, String(l)); assert.equal(FIRST, 'en');
  assert.deepEqual(['zh-cn', 'zh-tw', 'en', 'zh-Hans', 'zh-Hant', 'fr', '', null, 1, 'constructor'].map(toLang), ['zh-cn', 'zh-tw', 'en', 'zh-cn', 'zh-tw', null, null, null, null, null]);
  assert.deepEqual(Object.keys(LANGS), ['zh-cn', 'zh-tw', 'en']);
  for (const l of ['', '.zh-tw', '.en']) JSON.parse(fs.readFileSync(`public/manifest${l}.webmanifest`, 'utf8'));
});

test('用到 tr 的档案都有 import，也没有 import 了却没用', () => {
  for (const n of fs.readdirSync('src', { recursive: true }) as string[]) {
    const f = path.join('src', n); if (!/\.(ts|vue)$/.test(f) || f.endsWith('lib/i18n.ts')) continue;
    const s = fs.readFileSync(f, 'utf8'), has = /import \{[^}]*\btr\b[^}]*\} from '[^']*i18n\.ts'/.test(s), body = s.replace(/^import .*$/gm, ''), uses = /(?<![\w.$])tr\(/.test(body.replace(/<!--[\s\S]*?-->/g, ''));
    assert.equal(has, uses, `${f}：${uses ? '用了 tr 但没有 import' : 'import 了 tr 但没用到'}`);
  }
});

test('翻译表里没有重复的词条', () => {
  const seen = new Set(); for (const [, k] of fs.readFileSync('shared/i18n/en.ts', 'utf8').matchAll(/(?:^|[{,])\s*'((?:[^'\\]|\\.)+)':\s*'/gm)) { assert.ok(!seen.has(k), k); seen.add(k); }
  assert.ok(seen.size > 300, String(seen.size));
});

// 使用指南里括起来的按钮与栏位要跟那种语言的画面一样；改了画面的字，指南也要改（再执行 npm run guide）
test('使用指南：三种语言的章节一样，提到的名称画面上都有', async () => {
  const { BOOKS } = await import('../guide/book.ts'), { keys } = scan(), OUTSIDE = ['分享', '加入主画面', '加入主畫面', '允许', '允許', 'Share', 'Add to Home Screen', 'Allow'], shape = (l: Lang) => BOOKS[l].chapters.map(c => [c.key, c.pages.map(p => [...p.body.matchAll(/\[\[(\w+)/g)].map(m => m[1]))]); // OUTSIDE：手机与浏览器自己的
  for (const l of Object.keys(LANGS) as Lang[]) {
    const b = BOOKS[l], said = [...(b.cover.first + b.chapters.flatMap(c => c.pages.map(p => p.title + p.body)).join()).matchAll(l === 'en' ? /“([^”]+)”/g : /「([^」]+)」/g)].map(m => m[1]!), shown = new Set([...keys.keys()].map(k => translate(l, k).replace(/ \{n\}$/, ''))); // 「全部 3」在指南里只写「全部」
    assert.ok(said.length > 30, l);
    assert.deepEqual(shape(l), shape('zh-cn'), l); assert.deepEqual([...new Set(said)].filter(x => !OUTSIDE.includes(x) && !b.chapters.some(c => c.title === x) && !shown.has(x)), [], l);
  }
});
