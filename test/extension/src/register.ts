// Registers what this extension adds to the pages
import '../shared.ts';
import '../texts.ts';
import { h } from 'vue';
import { extend, type Spot } from '../../../src/extend.ts';
import { tr } from '../../../src/lib/i18n.ts';
import MottoCard from './MottoCard.vue';
import MottoView from './MottoView.vue';
import NotFound from './NotFound.vue';
// Marks every other place, so the test can see that all of them work and what they pass on
const spots: Spot[] = ['shell', 'side', 'home', 'day', 'settle', 'map', 'places', 'links', 'settings', 'guide'];
const book = { w: 192, h: 192, chapters: [{ key: 'start', title: 'Our house rules' }], pages: [0], url: () => '/logo-192.png' };
extend({
  pages: [{ path: '/motto', component: MottoView }, { path: '/s/:cid(\\d+)/album', name: 'circle-album', component: NotFound }],
  extras: { me: MottoCard, ...Object.fromEntries(spots.map(at => [at, (p: object) => h('small', { 'data-spot': at, 'data-props': JSON.stringify(p) }, '◆')])) },
  guide: { en: book, 'zh-cn': book, 'zh-tw': book },
  story: ({ data: d }) => d.act === 'motto' ? { text: tr('changed their motto'), lines: [{ label: tr('My motto'), before: d.was || '–', after: d.is || '–' }, `${d.is.length}/80`] } : undefined,
});
