import { ref } from 'vue';
import { tr } from './i18n.ts';
// A clock that keeps going, for "5 minutes ago" and "time left"
export const now = ref(Date.now());
export const tick = () => { now.value = Date.now(); };
setInterval(tick, 1e4); document.addEventListener('visibilitychange', tick);
export function ago(at: number) { const m = Math.floor((now.value - at) / 6e4); return m < 1 ? tr('Updated just now') : m < 60 ? tr('Updated {n} min ago', { n: m }) : tr('Updated {n} hr ago', { n: Math.floor(m / 60) }); }
export function left(until: number) { const m = Math.max(1, Math.ceil((until - now.value) / 6e4)); return m < 60 ? tr('{n} min left', { n: m }) : m % 60 ? tr('{h} hr {m} min left', { h: Math.floor(m / 60), m: m % 60 }) : tr('{n} hr left', { n: m / 60 }); }
export const howlong = (s: { using?: boolean; until: number }) => s.using ? tr('Using the app') : left(s.until); // In the list: how long is left, or that they have the app open right now
export const span = (m: number) => m < 60 ? tr('{n} min', { n: m }) : tr('{n} hour || {n} hours', { n: m / 60 });
export const far = (m: number) => m < 1000 ? tr('{n} m', { n: Math.round(m / 10) * 10 }) : tr('{n} km', { n: m < 1e4 ? (m / 1000).toFixed(1) : Math.round(m / 1000) });
