import { createApp } from 'vue';
import { createPinia } from 'pinia';
import './lib/theme.ts';
import './style.css';
import App from './App.vue';
import { router } from './router.ts';
import type { Guest } from '../shared/types.ts';

// 用 http 打开、但这个网站有 https 网址的话，自动转过去（自己电脑上测试的除外）。没有 https 的就照样用，只是少了 passkey、推播这些浏览器规定要 https 的功能
if (location.protocol === 'http:' && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) fetch('/api/site').then(r => r.json()).then((s: Guest) => { if (s.home) location.replace(s.home + location.pathname + location.search + location.hash); }).catch(() => {});
createApp(App).use(createPinia()).use(router).mount('#app');
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', e => { if (e.data?.go) router.push(e.data.go); });
}
