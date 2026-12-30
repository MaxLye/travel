import { ref, watchEffect } from 'vue';
import { pickLang, toLang, translate, type Lang } from '../../shared/i18n/index.ts';
import type { Args } from '../../shared/check.ts';
export { LANGS } from '../../shared/i18n/index.ts';
const read = () => { try { return localStorage.getItem('lang'); } catch { return null; } }; // Storage may be unavailable in private browsing
export const lang = ref<Lang>(toLang(read()) ?? pickLang(navigator.languages));
export const tr = (key: string, args?: Args) => translate(lang.value, key, args);
export const say = (...l: (string | false | 0 | undefined)[]) => l.filter(Boolean).join(lang.value === 'en' ? ' ' : ''); // Several sentences in a row: Chinese has no space between them
let picked = false; // Chosen on this page before signing in: save it to the account afterwards
export const takePicked = () => { const p = picked; picked = false; return p; };
export function useLang(v: Lang, own = false) { lang.value = v; if (own) picked = true; try { localStorage.setItem('lang', v); } catch { /* only affects the next visit */ } }
watchEffect(() => {
  document.documentElement.lang = lang.value;
  document.querySelector('link[rel=manifest]')?.setAttribute('href', lang.value === 'en' ? '/manifest.webmanifest' : `/manifest.${lang.value}.webmanifest`);
});
