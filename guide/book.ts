// What every language of the guide needs. The text is in zh-cn.ts, zh-tw.ts and en.ts; all three must have the same chapters and pages
import en from './en.ts';
import hans from './zh-cn.ts';
import hant from './zh-tw.ts';
import type { Lang } from '../shared/i18n/index.ts';
import type { Trip } from './trips.ts';
export interface Page { title: string; body: string } // body: [[name]] becomes a screenshot, [[name 300]] sets its width. shots.ts takes the screenshots and places the numbers
export interface Chapter { key: string; title: string; pages: Page[] }
export interface Book {
  cover: { name: string; title: string; slogan: string; toc: string; foot: string; date: string; first: string };
  data: { place: Trip; trip: string; people: [me: string, string, string, string]; kid: string; items: { ride: string; stay: string; dinner: string; massage: string; snacks: string; coffee: string; tuk: string; fruit: string; rice: string; ferry: string }; spots: [stay: string, meet: string, food: string]; chat: [plan: string, ok: string, ask: string, sure: string]; circle: [name: string, say: string]; dm: string; plan: [about: string, arrive: string, elephant: string, note: string]; poll: [ask: string, string, string, string] }; // The made-up people and expenses in the screenshots
  chapters: Chapter[];
}
export const BOOKS: Record<Lang, Book> = { 'zh-cn': hans, 'zh-tw': hant, en };
