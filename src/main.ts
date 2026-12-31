import { createApp } from 'vue';
import { createPinia } from 'pinia';
import './lib/theme.ts';
import './style.css';
import App from './App.vue';
import { ext, seal } from './extend.ts';
import { router } from './router.ts';
import type { Guest } from '../shared/types.ts';

// If the page was opened over http but this site has an https address, go there (except when testing on your own computer). Without https it still works, only without passkeys, notifications and other things browsers limit to https
if (location.protocol === 'http:' && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) fetch('/api/site').then(r => r.json()).then((s: Guest) => { if (s.home) location.replace(s.home + location.pathname + location.search + location.hash); }).catch(() => {});
seal(); for (const p of ext.flatMap(e => e.pages ?? [])) router.addRoute(p);
createApp(App).use(createPinia()).use(router).mount('#app');
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', e => { if (e.data?.go) router.push(e.data.go); });
}
