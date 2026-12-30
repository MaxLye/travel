// 使用指南每种语言要有的东西。内容在 zh-cn.ts、zh-tw.ts、en.ts，三份的章节与页数要一样
import en from './en.ts';
import hans from './zh-cn.ts';
import hant from './zh-tw.ts';
import type { Lang } from '../shared/i18n/index.ts';
import type { Trip } from './trips.ts';
export interface Page { title: string; body: string } // body：[[名字]] 换成截图，[[名字 300]] 是指定宽度；截图与标号由 shots.ts 拍
export interface Chapter { key: string; title: string; pages: Page[] }
export interface Book {
  cover: { name: string; title: string; slogan: string; toc: string; foot: string; date: string; first: string };
  data: { place: Trip; trip: string; people: [me: string, string, string, string]; kid: string; items: { ride: string; stay: string; dinner: string; massage: string; snacks: string; coffee: string; tuk: string; fruit: string; rice: string; ferry: string }; spots: [stay: string, meet: string, food: string]; chat: [plan: string, ok: string, ask: string, sure: string]; circle: [name: string, say: string]; dm: string; plan: [about: string, arrive: string, elephant: string, note: string]; poll: [ask: string, string, string, string] }; // 截图里虚构的人与账目
  chapters: Chapter[];
}
export const BOOKS: Record<Lang, Book> = { 'zh-cn': hans, 'zh-tw': hant, en };
