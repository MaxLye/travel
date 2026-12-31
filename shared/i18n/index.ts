// Languages: the code contains the English text itself, and that text is the key. The Chinese translations are in this folder (test/i18n.test.ts fails if one is missing)
//   {x}  fill in text    {@x}  fill in text that is translated too    "one || many"  chosen by whether n is 1
//   #xxx at the end of a key tells apart texts that are the same in English but not in other languages, such as "Name" and "Name#thing"
import hans from './zh-cn.ts';
import hant from './zh-tw.ts';
import type { Args } from '../check.ts';
export type Lang = 'zh-cn' | 'zh-tw' | 'en';
export const FIRST: Lang = 'en'; // The default, when nothing was chosen and none of the browser's languages match
export const LANGS: Record<Lang, string> = { 'zh-cn': '简体中文', 'zh-tw': '繁體中文', en: 'English' };
export const DICT: Partial<Record<Lang, Record<string, string>>> = { 'zh-cn': hans, 'zh-tw': hant };
// For extensions: their own texts, or another wording for one of ours. In English the key itself is the text, so an 'en' entry is only needed to change it
export function addTexts(more: Partial<Record<Lang, Record<string, string>>>) { for (const l of Object.keys(more) as Lang[]) DICT[l] = { ...DICT[l], ...more[l] }; }
export const isLang = (x: unknown): x is Lang => typeof x === 'string' && Object.hasOwn(LANGS, x);
export function translate(lang: Lang, key: string, args?: Args): string {
  const d = DICT[lang]; let s = d && Object.hasOwn(d, key) ? d[key] : key.replace(/#[a-z]+$/, '');
  if (s.includes(' || ')) s = s.split(' || ')[args?.n === 1 ? 0 : 1];
  return args ? s.replace(/\{(@?)(\w+)\}/g, (m, at, k) => !Object.hasOwn(args, k) ? m : at ? translate(lang, String(args[k])) : String(args[k])) : s;
}
// The language codes used before 2026-12-28. Accounts and devices may still have them and pages that have not updated still send them, so understand them; always store the new ones
const OLD: Record<string, Lang> = { 'zh-Hans': 'zh-cn', 'zh-Hant': 'zh-tw' };
export const toLang = (x: unknown): Lang | null => isLang(x) ? x : typeof x === 'string' && Object.hasOwn(OLD, x) ? OLD[x]! : null;
// For responses: a page that has not updated only knows the old codes, so it gets the old one back (asked is the code the page sent)
export const langFor = (asked: string | undefined, x: unknown) => { const l = toLang(x); return asked && Object.hasOwn(OLD, asked) && Object.keys(OLD).find(k => OLD[k] === l) as Lang | undefined || l; };
// Picks one in the browser's order of languages, or the default if none match
export function pickLang(list: readonly string[] | null | undefined): Lang {
  for (const x of list || []) {
    const l = String(x).toLowerCase();
    if (/^zh\b/.test(l)) return /hant|-(tw|hk|mo)\b/.test(l) ? 'zh-tw' : 'zh-cn';
    if (/^en\b/.test(l)) return 'en';
  }
  return FIRST;
}
