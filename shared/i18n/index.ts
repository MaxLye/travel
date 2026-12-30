// 多语系：程序里直接写简体原文，原文就是对照键；繁体与英文放在同资料夹的对照表（漏翻时 test/i18n.test.ts 会失败）
//   {x}  代入文字    {@x}  代入的文字也要翻译    「一 || 多」依 n 是不是 1 选用（英文单复数）
//   键尾的 #xxx 用来区分中文一样、英文不同的情况，例如「关闭」与「关闭#off」
import hant from './zh-tw.ts';
import en from './en.ts';
import type { Args } from '../check.ts';
export type Lang = 'zh-cn' | 'zh-tw' | 'en';
export const FIRST: Lang = 'en'; // 预设语言：没选过，浏览器的语言也对不上时用
export const LANGS: Record<Lang, string> = { 'zh-cn': '简体中文', 'zh-tw': '繁體中文', en: 'English' };
export const DICT: Partial<Record<Lang, Record<string, string>>> = { 'zh-tw': hant, en };
export const isLang = (x: unknown): x is Lang => typeof x === 'string' && Object.hasOwn(LANGS, x);
export function translate(lang: Lang, key: string, args?: Args): string {
  const d = DICT[lang]; let s = d && Object.hasOwn(d, key) ? d[key] : key.replace(/#[a-z]+$/, '');
  if (s.includes(' || ')) s = s.split(' || ')[args?.n === 1 ? 0 : 1];
  return args ? s.replace(/\{(@?)(\w+)\}/g, (m, at, k) => !Object.hasOwn(args, k) ? m : at ? translate(lang, String(args[k])) : String(args[k])) : s;
}
// 2026-12-28 以前的代号。账号和装置里可能还存着，还没更新的画面也会送来，所以要看得懂；要存的时候一律存新的
const OLD: Record<string, Lang> = { 'zh-Hans': 'zh-cn', 'zh-Hant': 'zh-tw' };
export const toLang = (x: unknown): Lang | null => isLang(x) ? x : typeof x === 'string' && Object.hasOwn(OLD, x) ? OLD[x]! : null;
// 回给画面的：还没更新的画面只认得旧代号，就回旧的给它（asked 是画面送来的代号）
export const langFor = (asked: string | undefined, x: unknown) => { const l = toLang(x); return asked && Object.hasOwn(OLD, asked) && Object.keys(OLD).find(k => OLD[k] === l) as Lang | undefined || l; };
// 依浏览器的语言顺序挑一个；对不上时用预设的
export function pickLang(list: readonly string[] | null | undefined): Lang {
  for (const x of list || []) {
    const l = String(x).toLowerCase();
    if (/^zh\b/.test(l)) return /hant|-(tw|hk|mo)\b/.test(l) ? 'zh-tw' : 'zh-cn';
    if (/^en\b/.test(l)) return 'en';
  }
  return FIRST;
}
