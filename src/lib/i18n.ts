import { ref, watchEffect } from 'vue';
import { pickLang, toLang, translate, type Lang } from '../../shared/i18n/index.ts';
import type { Args } from '../../shared/check.ts';
export { LANGS } from '../../shared/i18n/index.ts';
const read = () => { try { return localStorage.getItem('lang'); } catch { return null; } }; // 无痕模式可能不能存
export const lang = ref<Lang>(toLang(read()) ?? pickLang(navigator.languages));
export const tr = (key: string, args?: Args) => translate(lang.value, key, args);
let picked = false; // 登录前在这个画面自己选过：登录后要存进账号
export const takePicked = () => { const p = picked; picked = false; return p; };
export function useLang(v: Lang, own = false) { lang.value = v; if (own) picked = true; try { localStorage.setItem('lang', v); } catch { /* 只影响下次打开 */ } }
watchEffect(() => {
  document.documentElement.lang = lang.value;
  document.querySelector('link[rel=manifest]')?.setAttribute('href', lang.value === 'zh-cn' ? '/manifest.webmanifest' : `/manifest.${lang.value}.webmanifest`);
});
