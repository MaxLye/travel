// Works out all the colours of the page from one, and makes sure text has enough contrast (too light is darkened, too dark is lightened)
export const NAVY = '#3a5a94';
export const PRESETS: [string, string][] = [['Navy', NAVY], ['Lake', '#1a7a94'], ['Teal', '#0a6a56'], ['Olive', '#66702a'], ['Brick', '#a8452b'], ['Rose', '#a83a62'], ['Purple', '#6b4f9e'], ['Graphite', '#4a5261']];
const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const lum = (h: string) => { const [r, g, b] = rgb(h).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
export function palette(hex: string, dark: boolean) {
  let p = hex;
  if (dark) {
    const v = { bg: mix('#0e1116', hex, .08), card: mix('#181c23', hex, .12), soft: mix('#242933', hex, .16), line: mix('#333a46', hex, .18) };
    while (Math.min(contrast(p, v.soft), contrast(p, mix(p, '#000000', .86))) < 5.5) p = mix(p, '#ffffff', .08);
    return { ...v, pri: p, 'on-pri': mix(p, '#000000', .86) };
  }
  const v = { bg: mix('#ffffff', hex, .07), card: '#ffffff', soft: mix('#ffffff', hex, .13), line: mix('#ffffff', hex, .22) };
  while (Math.min(contrast(p, v.soft), contrast(p, '#ffffff')) < 5) p = mix(p, '#000000', .06);
  return { ...v, pri: p, 'on-pri': '#ffffff' };
}
const mq = matchMedia('(prefers-color-scheme: dark)');
let current = NAVY;
export function setTheme(hex?: string | null) {
  current = /^#[0-9a-f]{6}$/i.test(hex || '') ? hex! : NAVY;
  const v = palette(current, mq.matches);
  for (const [k, c] of Object.entries(v)) document.documentElement.style.setProperty('--' + k, c);
  document.querySelectorAll<HTMLMetaElement>('meta[name=theme-color]').forEach(m => { m.content = v.bg; });
}
// Remembered on this device, so the default colour does not flash next time
export function useTheme(hex: string | null) { setTheme(hex); try { hex ? localStorage.setItem('theme', hex) : localStorage.removeItem('theme'); } catch { /* private browsing */ } }
mq.addEventListener('change', () => setTheme(current));
try { setTheme(localStorage.getItem('theme')); } catch { setTheme(); }
