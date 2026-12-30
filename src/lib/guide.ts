// The guide: the page images and the PDF are made by npm run guide (the text is in guide/), one set per language
import type { RouteLocationNormalizedLoaded } from 'vue-router';
import en from '../guide/en/book.json';
import hans from '../guide/zh-cn/book.json';
import hant from '../guide/zh-tw/book.json';
import { lang } from './i18n.ts';
import { computed } from 'vue';
const FILES = import.meta.glob<string>('../guide/*/*.{webp,pdf}', { eager: true, query: '?url', import: 'default' }), BOOKS = { 'zh-cn': hans, 'zh-tw': hant, en };
export type Topic = 'start' | 'group' | 'invite' | 'expense' | 'read' | 'settle' | 'chat' | 'talk' | 'plan' | 'map' | 'members' | 'history' | 'push' | 'me';
// Which one goes with the current language
export const guide = computed(() => { const b = BOOKS[lang.value], url = (f: string) => FILES[`../guide/${lang.value}/${f}`]!; return { w: b.w, h: b.h, pdf: url('guide.pdf'), chapters: b.chapters, pages: b.pages.map((at, i) => ({ n: i + 1, src: url(`${String(i + 1).padStart(2, '0')}.webp`), title: b.chapters[at]!.title, at })) }; });
const TAB: Record<string, Topic> = { expenses: 'read', settle: 'settle', chat: 'chat', plan: 'plan', map: 'map', members: 'members', activity: 'history' };
// Which chapter goes with the current page; start at the beginning if there is none
export const topicOf = (r: RouteLocationNormalizedLoaded): Topic | undefined => TAB[r.meta.tab || ''] || (r.path === '/me' ? 'me' : /^\/(dm|s)\//.test(r.path) ? 'talk' : undefined);
