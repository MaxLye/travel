import { ref } from 'vue';
import { tr } from './i18n.ts';
// 会自己往前走的时间，给「几分钟前」「还剩多久」用
export const now = ref(Date.now());
export const tick = () => { now.value = Date.now(); };
setInterval(tick, 1e4); document.addEventListener('visibilitychange', tick);
export function ago(at: number) { const m = Math.floor((now.value - at) / 6e4); return m < 1 ? tr('刚刚更新') : m < 60 ? tr('{n} 分钟前更新', { n: m }) : tr('{n} 小时前更新', { n: Math.floor(m / 60) }); }
export function left(until: number) { const m = Math.max(1, Math.ceil((until - now.value) / 6e4)); return m < 60 ? tr('剩 {n} 分钟', { n: m }) : m % 60 ? tr('剩 {h} 小时 {m} 分钟', { h: Math.floor(m / 60), m: m % 60 }) : tr('剩 {n} 小时', { n: m / 60 }); }
export const howlong = (s: { using?: boolean; until: number }) => s.using ? tr('使用中') : left(s.until); // 名单上：还剩多久，或对方正开着同行账
export const span = (m: number) => m < 60 ? tr('{n} 分钟', { n: m }) : tr('{n} 小时', { n: m / 60 });
export const far = (m: number) => m < 1000 ? tr('{n} 米', { n: Math.round(m / 10) * 10 }) : tr('{n} 公里', { n: m < 1e4 ? (m / 1000).toFixed(1) : Math.round(m / 1000) });
