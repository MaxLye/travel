// 把环境变数里的设定读进来（每一项的说明见 .env.example）。写错的话直接停下来说哪里错，只有架设的人看得到，所以不用翻译
import { CUR, DEFAULTS, setConfig, type Config, type Keep, type Unit } from '../shared/config.ts';
export interface ConfigEnv { TIMEZONE?: string; KEEP_PHOTOS?: string; KEEP_CHAT?: string; CURRENCIES?: string; DEFAULT_CURRENCY?: string }
export const CONFIG_KEYS = ['TIMEZONE', 'KEEP_PHOTOS', 'KEEP_CHAT', 'CURRENCIES', 'DEFAULT_CURRENCY'] as const satisfies (keyof ConfigEnv)[];

const bad = (k: string, v: string, how: string): never => { throw new Error(`${k}=${v} 不正确：${how}`); };
// 30d、6m、1y；off 是一直留着
function keep(k: 'KEEP_PHOTOS' | 'KEEP_CHAT', v: string, first: Keep | null): Keep | null {
  if (!v) return first; if (v === 'off') return null;
  const m = /^([1-9]\d{0,3})([dmy])$/.exec(v); return m ? { n: Number(m[1]), unit: m[2] as Unit } : bad(k, v, '要写成 90d（天）、6m（个月）、1y（年），或 off（不删除）');
}
// 小数不是两位的币别（ISO 4217）。写死在这里，不问系统：不同版本给的不一样，已经记下的金额就会对不上
const DEC: Record<string, number> = Object.fromEntries([...'BIF CLP DJF GNF ISK KMF PYG RWF UGX UYI VUV XAF XOF XPF'.split(' ').map(c => [c, 0]), ...'BHD IQD JOD KWD LYD OMR TND'.split(' ').map(c => [c, 3])]);
// BND,PKR 或 BND:B$:2（代号:符号:小数位数）。没写符号就显示代号
function currencies(v: string): Config['currencies'] {
  const out: Config['currencies'] = {};
  for (const x of v.split(',').map(s => s.trim()).filter(Boolean)) {
    const [code = '', sign = '', dec = '', ...more] = x.split(':').map(s => s.trim()); if (more.length || !/^[A-Z]{3}$/.test(code) || sign.length > 6 || !/^[0-3]?$/.test(dec)) bad('CURRENCIES', x, '要写成 BND 或 BND:B$:2（三个大写字母的代号:符号:小数位数 0 到 3）');
    if (Object.hasOwn(CUR, code)) bad('CURRENCIES', x, '内建已经有这个币别，不用再写');
    out[code] = { sign: sign || code, dec: dec ? Number(dec) : DEC[code] ?? 2 };
  }
  return out;
}
export function parseConfig(env: ConfigEnv): Config {
  const [zone, photos, chat, cur, first] = CONFIG_KEYS.map(k => (env[k] || '').trim()) as [string, string, string, string, string];
  if (zone) try { new Intl.DateTimeFormat('en', { timeZone: zone }); } catch { bad('TIMEZONE', zone, '要写成 Asia/Tokyo 这样的时区名称'); }
  if (first && !/^[A-Z]{3}$/.test(first)) bad('DEFAULT_CURRENCY', first, '要写三个大写字母的代号，例如 USD');
  const more = currencies(cur); if (first && !Object.hasOwn(CUR, first) && !Object.hasOwn(more, first)) bad('DEFAULT_CURRENCY', first, '没有这个币别，要先加进 CURRENCIES');
  return { zone: zone || DEFAULTS.zone, photos: keep('KEEP_PHOTOS', photos.toLowerCase(), DEFAULTS.photos), chat: keep('KEEP_CHAT', chat.toLowerCase(), DEFAULTS.chat), currencies: more, currency: first || null };
}

let from: string | undefined; // 同一份环境只读一次
export function useEnv(env: ConfigEnv) { const now = JSON.stringify(CONFIG_KEYS.map(k => env[k])); if (now === from) return; setConfig(parseConfig(env)); from = now; }
