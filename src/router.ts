import { createRouter, createWebHistory } from 'vue-router';
import HomeView from './views/HomeView.vue';
import MeView from './views/MeView.vue';
import AdminView from './views/AdminView.vue';
import InfoView from './views/InfoView.vue';
import DmView from './views/DmView.vue';
import DmAlbumView from './views/DmAlbumView.vue';
import CircleView from './views/CircleView.vue';
import CircleAlbumView from './views/CircleAlbumView.vue';
import JoinView from './views/JoinView.vue';
import GroupView from './views/GroupView.vue';
import ExpensesTab from './views/ExpensesTab.vue';
import SettleTab from './views/SettleTab.vue';
import ChatTab from './views/ChatTab.vue';
import AlbumTab from './views/AlbumTab.vue';
import PlanTab from './views/PlanTab.vue';
import MapTab from './views/MapTab.vue';
import MembersTab from './views/MembersTab.vue';
import ActivityTab from './views/ActivityTab.vue';

declare module 'vue-router' { interface RouteMeta { cls?: string; tab?: string; album?: boolean; public?: boolean } }
export const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: (to, from, saved) => saved || { top: 0 },
  routes: [ // The names are how an extension replaces a page
    { path: '/', name: 'home', component: HomeView },
    { path: '/me', name: 'me', component: MeView },
    { path: '/admin', name: 'admin', component: AdminView },
    { path: '/:page(about|privacy|terms)', name: 'info', component: InfoView, meta: { public: true } },
    { path: '/dm/:uid(\\d+)', name: 'dm', component: DmView, meta: { cls: 'chatting dm' } },
    { path: '/dm/:uid(\\d+)/album', name: 'dm-album', component: DmAlbumView },
    { path: '/s/:cid(\\d+)', name: 'circle', component: CircleView, meta: { cls: 'chatting dm' } },
    { path: '/s/:cid(\\d+)/album', name: 'circle-album', component: CircleAlbumView },
    { path: '/join/:token', name: 'join', component: JoinView, meta: { public: true } },
    { path: '/g/:gid(\\d+)', component: GroupView, children: [
      { path: '', component: ExpensesTab, meta: { tab: 'expenses' } },
      { path: 'expenses', component: ExpensesTab, meta: { tab: 'expenses' } },
      { path: 'settle', component: SettleTab, meta: { tab: 'settle' } },
      { path: 'chat', component: ChatTab, meta: { tab: 'chat', cls: 'chatting' } },
      { path: 'album', component: AlbumTab, meta: { tab: 'chat', album: true } },
      { path: 'plan', component: PlanTab, meta: { tab: 'plan' } },
      { path: 'map', component: MapTab, meta: { tab: 'map', cls: 'mapping' } },
      { path: 'members', component: MembersTab, meta: { tab: 'members' } },
      { path: 'activity', component: ActivityTab, meta: { tab: 'activity' } },
    ] },
    { path: '/:rest(.*)*', redirect: '/' },
  ],
});
